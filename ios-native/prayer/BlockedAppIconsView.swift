import FamilyControls
import ManagedSettings
import React
import SwiftUI
import UIKit

/// A row of the real icons of what the user chose to pause.
///
/// The app never learns which apps these are: `Label(token)` is drawn by the
/// system from the opaque token, so this has to be a native view.
private struct BlockedAppIconsRow: View {
  let selection: FamilyActivitySelection

  private static let slot: CGFloat = 36
  private static let gap: CGFloat = 8

  private var icons: [AnyView] {
    selection.applicationTokens.map { AnyView(Label($0)) }
      + selection.categoryTokens.map { AnyView(Label($0)) }
      + selection.webDomainTokens.map { AnyView(Label($0)) }
  }

  var body: some View {
    GeometryReader { geometry in
      let all = icons
      let fits = max(1, Int((geometry.size.width + Self.gap) / (Self.slot + Self.gap)))
      // The last slot is given up to the "+N" when not everything fits.
      let shown = all.count <= fits ? all.count : fits - 1

      HStack(spacing: Self.gap) {
        ForEach(0..<shown, id: \.self) { index in
          all[index]
            .labelStyle(.iconOnly)
            // The system draws these at text size and ignores frames.
            .scaleEffect(1.6)
            .frame(width: Self.slot, height: Self.slot)
        }
        if all.count > shown {
          Text("+\(all.count - shown)")
            .font(.system(size: 13, weight: .semibold))
            .foregroundColor(.secondary)
            .frame(width: Self.slot, height: Self.slot)
        }
      }
      .frame(maxHeight: .infinity)
    }
  }
}

final class BlockedAppIconsContainer: UIView {
  private let host = UIHostingController(
    rootView: BlockedAppIconsRow(selection: FamilyActivitySelection()))

  /// Changes whenever JavaScript re-reads the selection.
  @objc var revision: NSNumber = 0 {
    didSet { reload() }
  }

  override init(frame: CGRect) {
    super.init(frame: frame)
    host.view.backgroundColor = .clear
    host.overrideUserInterfaceStyle = .dark
    addSubview(host.view)
    reload()
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    host.view.frame = bounds
  }

  private func reload() {
    host.rootView = BlockedAppIconsRow(
      selection: PrayerAppSelection.load() ?? FamilyActivitySelection())
  }
}

@objc(BlockedAppIconsViewManager)
class BlockedAppIconsViewManager: RCTViewManager {
  override func view() -> UIView! {
    BlockedAppIconsContainer()
  }

  override static func requiresMainQueueSetup() -> Bool {
    true
  }
}
