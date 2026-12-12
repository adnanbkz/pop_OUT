// When the pet may pop up on its own with a cheerful line ("You're in the zone ✨").
//
// It used to run a 15-minute timer from launch, with or without a session, and pop up over
// whatever was on screen: meetings, games, presentations. Now the timer only runs during a
// session, and a bubble shows only while focus time is being counted.
import type { Session, Settings } from './types.ts';

/** Run the motivation timer? Only during a session that is running (not paused, away or done). */
export function wantsMotivationTimer(settings: Settings, session: Session | null): boolean {
  if (!settings.desktopPetEnabled || !(settings.motivationIntervalMin > 0)) return false;
  if (!session || session.done) return false;
  // A brief neutral stop (Alt-Tab, the taskbar) keeps the timer; going off track restarts it.
  return session.status === 'focus' || session.status === 'neutral';
}

/**
 * May a scheduled bubble show now? Only while focus time is counted, and never over a full-screen
 * app, game or presentation (`busy`, asked from Windows only at this moment).
 */
export function mayShowScheduledMotivation(settings: Settings, session: Session | null, busy: boolean): boolean {
  return wantsMotivationTimer(settings, session) && session?.status === 'focus' && !busy;
}
