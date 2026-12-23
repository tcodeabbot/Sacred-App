/**
 * setOnboardingCompleted must create the profiles row when it is missing.
 *
 * It used to be an update. An update matching no row reports success and writes
 * nothing, so an account without a profile finished onboarding, saw it saved,
 * and was sent through onboarding again on the next sign-in.
 */

const mockUpsert = jest.fn();
const mockUpdate = jest.fn();
const mockFrom = jest.fn(() => ({ upsert: mockUpsert, update: mockUpdate }));

jest.mock('@/config/supabase', () => ({
  supabase: { auth: {}, from: (...args: unknown[]) => (mockFrom as any)(...args) },
}));

describe('setOnboardingCompleted', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUpsert.mockResolvedValue({ error: null });
  });

  it('upserts the profile so a missing row is created', async () => {
    const { setOnboardingCompleted } = require('@/lib/database');

    await setOnboardingCompleted('user-123');

    expect(mockFrom).toHaveBeenCalledWith('profiles');
    expect(mockUpsert).toHaveBeenCalledWith(
      { id: 'user-123', onboarding_completed: true },
      { onConflict: 'id' }
    );
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('throws when the write fails', async () => {
    mockUpsert.mockResolvedValue({ error: new Error('denied') });
    const { setOnboardingCompleted } = require('@/lib/database');

    await expect(setOnboardingCompleted('user-123')).rejects.toThrow('denied');
  });
});
