/**
 * The two lists in withPrayerOverlay.js that must agree.
 *
 * A native source has to be in both: MAIN_TARGET_SOURCES, which copies it from
 * ios-native/ into ios/ at prebuild, and the `files` array in
 * addNativeModuleToMainTarget, which puts it in the Xcode target's Sources
 * phase. Being in only the first means the file lands on disk and is never
 * compiled — the exact failure that once left PrayerAppSelection.swift out of
 * the binary while it sat there in the project group.
 *
 * Nothing in the build complains about that: the app builds, and the native
 * module is simply missing at runtime. So this is checked here instead.
 */
import fs from 'fs';
import path from 'path';

const pluginPath = path.join(__dirname, '..', 'plugins', 'withPrayerOverlay.js');
const plugin = fs.readFileSync(pluginPath, 'utf8');

/** The paths copied out of ios-native/ at prebuild. */
function copiedSources(): string[] {
  const block = /const MAIN_TARGET_SOURCES = \[([\s\S]*?)\]/.exec(plugin);
  if (!block) throw new Error('MAIN_TARGET_SOURCES not found in the plugin');

  return Array.from(block[1].matchAll(/'([^']+)'/g)).map((match) => match[1]);
}

/** The file names added to the main target's Sources build phase. */
function compiledFiles(): string[] {
  const block = /function addNativeModuleToMainTarget[\s\S]*?const files = \[([\s\S]*?)\];/.exec(
    plugin
  );
  if (!block) throw new Error('the files array not found in addNativeModuleToMainTarget');

  return Array.from(block[1].matchAll(/name: '([^']+)'/g)).map((match) => match[1]);
}

describe('every native source is both copied and compiled', () => {
  it('finds both lists', () => {
    expect(copiedSources().length).toBeGreaterThan(0);
    expect(compiledFiles().length).toBeGreaterThan(0);
  });

  it('compiles everything it copies', () => {
    const compiled = compiledFiles();
    const missing = copiedSources()
      .map((source) => path.basename(source))
      .filter((name) => !compiled.includes(name));

    expect(missing).toEqual([]);
  });

  it('copies everything it compiles', () => {
    const copied = copiedSources().map((source) => path.basename(source));
    const missing = compiledFiles().filter((name) => !copied.includes(name));

    expect(missing).toEqual([]);
  });

  /** A path in the list that is not on disk makes prebuild throw. */
  it('points only at files that exist in ios-native', () => {
    for (const source of copiedSources()) {
      expect(fs.existsSync(path.join(__dirname, '..', 'ios-native', source))).toBe(true);
    }
  });

  /**
   * The blocked-app icons are only reachable through this view manager, and a
   * Swift @objc class is invisible to React Native without its .m export.
   */
  it('includes the blocked-app icon view and its Objective-C export', () => {
    const compiled = compiledFiles();

    expect(compiled).toContain('PrayerBlockedAppsView.swift');
    expect(compiled).toContain('PrayerBlockedAppsViewManager.swift');
    expect(compiled).toContain('PrayerBlockedAppsViewManager.m');
  });

  it('declares each Objective-C file as Objective-C, not Swift', () => {
    const entries = Array.from(
      /function addNativeModuleToMainTarget[\s\S]*?const files = \[([\s\S]*?)\];/
        .exec(plugin)![1]
        .matchAll(/name: '([^']+)', type: '([^']+)'/g)
    );

    for (const [, name, type] of entries) {
      expect(type).toBe(name.endsWith('.m') ? 'sourcecode.c.objc' : 'sourcecode.swift');
    }
  });
});

describe('the view manager export matches the Swift view', () => {
  const view = fs.readFileSync(
    path.join(__dirname, '..', 'ios-native', 'prayer', 'PrayerBlockedAppsView.swift'),
    'utf8'
  );
  const objcExport = fs.readFileSync(
    path.join(__dirname, '..', 'ios-native', 'prayer', 'PrayerBlockedAppsViewManager.m'),
    'utf8'
  );

  /**
   * React Native matches the names in the .m file to the props JS passes. A
   * prop added to the Swift view without a line there is silently ignored,
   * with no warning at build or run time.
   */
  it('exports every @objc prop the view declares', () => {
    const props = Array.from(view.matchAll(/@objc var (\w+)/g)).map((match) => match[1]);

    expect(props.length).toBeGreaterThan(0);
    for (const prop of props) {
      expect(objcExport).toContain(`RCT_EXPORT_VIEW_PROPERTY(${prop},`);
    }
  });

  it('exports the callback the view uses to report what it drew', () => {
    expect(view).toContain('@objc var onRenderedCount');
    expect(objcExport).toContain('RCT_EXPORT_VIEW_PROPERTY(onRenderedCount, RCTDirectEventBlock)');
  });

  /** The JS component looks the view manager up by this exact name. */
  it('registers the name the JS component asks UIManager for', () => {
    const jsComponent = fs.readFileSync(
      path.join(__dirname, '..', 'components', 'home', 'BlockedAppIcons.tsx'),
      'utf8'
    );

    expect(jsComponent).toContain("COMPONENT_NAME = 'PrayerBlockedAppsView'");
    expect(objcExport).toContain('RCT_EXTERN_MODULE(PrayerBlockedAppsViewManager, RCTViewManager)');
  });
});
