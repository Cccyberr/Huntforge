// A small demo hunt seeded on startup (join code DEMO42) so anyone can try playing without Claude.
// Real hunts are written by the customer's own Claude through the MCP tools.
export const DEMO_HUNT = {
  title: 'The Case of the Missing Receipt',
  theme: 'An office mystery you can solve from anywhere',
  location: 'Online: playable from any phone',
  intro: 'A ₹4,999 receipt has vanished from the finance team\'s desk, and the auditors arrive at 6 pm.\n\nFive clues stand between you and the culprit. Every answer is one or two words. Hints cost points, so use them wisely.',
  finaleMessage: 'Case closed! The receipt was under the keyboard the whole time. Show this screen to the organiser.',
  hintPenaltyPercent: 25,
  clues: [
    {
      title: 'The Desk', points: 100,
      riddle: 'I have keys but open no locks.\nI have space but no room.\nYou can enter, but you can never go inside.\n\nThe culprit last touched me. What am I?',
      answer: 'keyboard', acceptedAnswers: ['a keyboard', 'computer keyboard'],
      hints: ['You are probably touching one right now.', 'It sits in front of a monitor.'],
    },
    {
      title: 'The Locker Code', points: 100,
      riddle: 'The suspect\'s locker opens with a number:\nthe sides of a hexagon plus the legs of a spider.',
      answer: '14', acceptedAnswers: ['fourteen'],
      hints: ['A hexagon has 6 sides.', 'Spiders have 8 legs.'],
    },
    {
      title: 'The Garden City', points: 150,
      riddle: 'A cab receipt shows a drop-off in India\'s "Garden City",\nhome of HSR Layout and a thousand startups.\nWhich city?',
      answer: 'Bengaluru', acceptedAnswers: ['bangalore', 'bengaluru city', 'blr'],
      hints: ['It is the capital of Karnataka.', 'B _ N G _ L _ R U'],
    },
    {
      title: 'The Coin Toss', points: 150,
      riddle: 'The suspect paid the chai-wala with something that has a head and a tail but no body.\nWhat was it?',
      answer: 'coin', acceptedAnswers: ['a coin', 'coins'],
      hints: ['Heads or tails?', 'Smaller than a note.'],
    },
    {
      title: 'The Trail', points: 200,
      riddle: 'Last clue. The more of me you take, the more of me you leave behind.\nFollow them back to the desk.',
      answer: 'footsteps', acceptedAnswers: ['steps', 'footprints', 'foot steps'],
      hints: ['You make them when you walk.', 'Foot _ _ _ _ _'],
    },
  ],
};
