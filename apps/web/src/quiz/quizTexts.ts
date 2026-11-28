// Quiz Event: the owner's chat texts (spec §1 and §8). Word for word, emoji included.

export const QUIZ_ANNOUNCE_TEXTS = {
  morning: '📢 [FLYFF QUIZ EVENT] Good morning, Madrigalians! The Quiz Event will begin in 15 minutes! Test your FlyFF knowledge, compete against other players, and win exciting rewards! Click the Quiz Event icon to join!',
  afternoon: '📢 [FLYFF QUIZ EVENT] Attention, Madrigalians! The Quiz Event will begin in 15 minutes! Prepare yourself and get ready to win exciting rewards!',
  evening: '📢 [FLYFF QUIZ EVENT] The Evening Quiz Event will begin in 15 minutes! Join now, test your FlyFF knowledge, and claim your rewards!',
};

/** The chat line when an event ends; the count is of human winners only. */
export function endText(humanWinners: number): string {
  if (humanWinners <= 0) {
    return '📢 [FLYFF QUIZ EVENT] The event has ended! Unfortunately, there are 0 winners this round. Better luck next time, Madrigalians!';
  }
  if (humanWinners === 1) {
    return '🏆 [FLYFF QUIZ EVENT] Congratulations! We have 1 winner who successfully completed all 10 questions! See you at the next Quiz Event!';
  }
  return `🏆 [FLYFF QUIZ EVENT] The event has officially ended! Congratulations to our ${humanWinners} winners who successfully answered all 10 questions! Thank you for participating!`;
}

export const CANCEL_TEXT = '📢 [FLYFF QUIZ EVENT] The Quiz Event has been cancelled this round. Sorry, Madrigalians, see you at the next one!';
export const MISSED_TEXT = '📢 [FLYFF QUIZ EVENT] The Quiz Event could not start this round. Sorry, Madrigalians, see you at the next one!';
