// custom (owner 2026-11-28, Quiz Event; docs/superpowers/specs/2026-11-28-quiz-event-design.md "Game"): every word the
// Quiz Event shows in the game. The owner's own lines (the pre-quiz two, the victory three, the icon's label) are kept
// exactly as the owner wrote them, emoji included; the rest is the window's.

export const QUIZ_TEXTS = {
  /** The window's title bar and its Start menu line. */
  title: 'Quiz Event',
  heading: 'FlyFF Quiz Event',
  /** The HUD icon's label (owner), the countdown under it, or LIVE while the quiz runs. */
  iconLabel: 'QUIZ EVENT',
  live: 'LIVE',
  about: 'Answer 10 FlyFF questions in a row, 10 seconds each. One wrong or late answer and you are out. '
    + 'Everyone who answers all of them wins the reward, sent by mail.',
  schedule: 'Every day at {times} (Manila time)',
  scheduleNone: 'No rounds are planned right now.',
  off: 'The Quiz Event is off right now.',
  nextRound: 'Next round: {time} (in {left}).',
  startsIn: 'Starts in {clock}',
  running: 'The quiz is running now!',
  joinedCount: '{count} joined',
  loading: 'Checking the quiz…',
  lobby: 'Press JOIN to take part. Stay online: the quiz opens here by itself at the start.',
  waiting: 'You joined! Stay online: the quiz opens here by itself at the start.',
  joinedNow: 'You joined this round.',
  joinedAlready: 'Your account already joined this round.',
  started: 'This round has already started. Join the next one!',
  ended: 'This round is over. See you at the next one!',
  /** The owner's two pre-quiz lines, over the 15… 14… 13… countdown. */
  preHead: '⚔️ THE FLYFF QUIZ EVENT IS ABOUT TO BEGIN!',
  preLine: 'Prepare yourself, Madrigalian! Answer 10 questions correctly to win!',
  question: 'Question {position}/{total}',
  right: 'Correct!',
  rightNext: 'Next: question {position}/{total}…',
  sending: 'Sending your answer…',
  gameOver: 'GAME OVER',
  timesUp: "TIME'S UP",
  timesUpLine: 'No answer in time.',
  yourAnswer: 'Your answer: {letter}',
  rightAnswer: 'The right answer: {answer}',
  /** Game Over / Time's Up while the server still holds the right answer (somebody may still answer that question). */
  answerHeld: 'The right answer shows once everyone has answered this question.',
  /** The owner's three victory lines. */
  winHead: '🏆 CONGRATULATIONS!',
  winLine: 'YOU HAVE SUCCESSFULLY COMPLETED THE FLYFF QUIZ EVENT!',
  winLine2: 'You are one of the winners!',
  // custom (owner 2026-12-09): within seconds now (the Database server reads the web's mails every second)
  reward: 'Your reward comes by mail and goes into your bag in a few seconds (or waits in your mailbox if your bag is full).',
  password: 'Type your password to take part in the quiz.',
  wrong: 'Wrong password.',
  banned: 'This account is banned.',
  unreachable: "Can't reach the quiz service. Try again in a moment.",
  tooMany: 'Too many tries. Wait a little and try again.',
  closed: 'Joining is closed for this round.',
  character: "Couldn't find your character. Log in again and retry.",
  server: 'Something went wrong. Try again.',
  join: 'JOIN',
  close: 'CLOSE',
} as const;

/** The four choices' letters, by the shown index. */
export const QUIZ_LETTERS = ['A', 'B', 'C', 'D'] as const;

export const fillQuiz = (text: string, values: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
