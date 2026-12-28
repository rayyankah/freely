# Freely

Freely is for anonymous surveys that people can answer in American Sign Language (ASL). You sign, the people who run the survey get your answer in writing, and they never see your face. I made it for the [IRIS 5 Hackathon](https://www.sign-speak.com/hackathon).

You can try it at [freely-alpha.vercel.app](https://freely-alpha.vercel.app). [docs/JUDGES.md](docs/JUDGES.md) is a five-minute tour.

![The end of the demo: the answer that was just sent stands among six others](docs/pictures/answers.jpg)

## Why I made it

In February 2026, British Columbia put a survey online about language services for deaf children. You could answer it in ASL too, but then you had to [book a video call](https://engage.gov.bc.ca/deafandhardofhearing/online-survey-asl-version/) with an interpreter and a government representative, and it was recorded. The same page asked people to leave out anything that could identify them, which is hard to do on a video of your face.

Blurring the face doesn't work either. In ASL it's [part of the grammar](https://par.nsf.gov/servlets/purl/10381432), eyebrows included. So you either show your face or you write in English, and for many Deaf people English is a second language.

I looked for other surveys that take answers in ASL and found three more, from Illinois and Minnesota. Staff see your face in all four, and three of them promised anonymity or asked you not to identify yourself. The links and quotes are in [docs/survey-audit.md](docs/survey-audit.md).

## What it does

![Question 2 of the demo, signed by the avatar, with the ways to answer beside it](docs/pictures/question.jpg)

Every question is there in English and in ASL, signed by Sign-Speak's avatar. You sign your answer to the camera and get it back as text, usually a few seconds after you stop. If something is wrong, you fix the text or sign again. You can also have the avatar sign the text back to you, so you don't need to rely on your English to check it. Typing works too.

Before you send, you see everything the organisation will get ([picture](docs/pictures/check.jpg)). Freely marks words that could give you away, like a name or "my interpreter", and you decide what to do about them. If the organisation writes back, the reply shows up on the same link in English and ASL.

If you're the one asking, you pick a ready-made survey or write your own questions, and the avatar signs them for you. You get a link, a message to send with it, and a poster with a QR code. Once enough people have answered, you can close the survey and read the answers.

## How it keeps you anonymous

The video goes from your browser to Sign-Speak. It never reaches my server, and the organisation has no way to get it.

Nobody can read answers while the survey is open. If they could, they'd only have to look before and after you answer to know which words are yours. Closing a survey is final once somebody has read it. At least five people have to answer first (whoever makes the survey can set that to anything from 3 to 20), and a question that fewer people answered stays hidden.

The answers come in random order with no dates. The organisation isn't told which ones were signed either, because a team may have only one Deaf person on it.

The words that get marked before you send come from plain rules in [shared/clues.ts](shared/clues.ts), and they run in your browser.

Sign-Speak does get the video, since its software does the reading, and its terms let it use what it gets to improve that software. Freely tells you this and asks you to agree before the camera goes on.

## How it uses Sign-Speak

![The video goes from the browser to Sign-Speak, and the organisation gets only the words](docs/pictures/how-it-works.jpg)

| When | Endpoint | What it does |
|---|---|---|
| You sign an answer | `POST /v1/realtime/client_secrets`, then WebRTC to `POST /v1/realtime/calls` | The browser sends the video straight to Sign-Speak. The server only asks for a secret that works for one call |
| The words appear | `iris.5.view` with `iris.5.glimpse` for the first words, and `slr.continuous` | Each phrase is locked when the reading is sure of it |
| You sign without pressing buttons (optional) | `slr.sign_activity_detection` | The reading starts when you sign toward the camera |
| The avatar signs your words back | `slg.render` in the same call | You can check the meaning in ASL |
| You correct a word | `POST /v1/feedback` | Sign-Speak gets the corrected words |
| Questions with their choices, replies and answers are signed | `POST /v1/sign/generations` with `slg.3.md` | Nobody has to be filmed |

The rules about anonymity are ordinary code in [shared/rules.ts](shared/rules.ts), with tests in [tests/rules.test.ts](tests/rules.test.ts). [tests/app.test.ts](tests/app.test.ts) tries to read the answers before and after one person sends theirs, and to slip in an answer while the survey is closing.

## Run it

You need Node 20 or newer and a Sign-Speak secret key.

```
npm install
copy env.example .env.local     (then put your key in it)
npm start                       builds the site and serves it at http://localhost:5180
```

Without a key you can still type answers, make surveys and read results. Data goes to `.data/store.json`, or to Upstash Redis if its settings are there.

`npm test` runs the unit tests. With the site running, `node tools/flow-check.mjs` clicks through the whole thing in a browser and checks what each screen does.

## How well does the reading work?

`npm run readback` has the avatar sign 20 survey answers and lets IRIS 5 read them. I wrote down the key words of each answer first. On 27 December 2026, IRIS 5 caught all of them in 13 of the 20 ([results](results/readback-iris.5.view.md)). With another of Sign-Speak's avatars it was 11 ([results](results/readback-iris.5.view-subject-2.md)). One of the misses was "Nobody told me the meeting was moved", which came back as "There's no one for me to move." It's why you get to check the text before anything is sent.

The signer in all my tests was an avatar. I don't know yet how well it reads Deaf signers, and that's the next thing I want to test.

## What it can't do

It only reads ASL, because IRIS 5 does. The marked words come from simple rules, so some will be missed, and what you say can always give you away.

An organisation could also send in fake answers until there are enough to open the survey, and then it would know which ones are real. Freely can't detect that. And whoever runs the server could read the stored answers, though there are no names, dates or devices in them.

## Licence

MIT. The signed clips in `public/asl/` are made with Sign-Speak's avatar, and Sign-Speak's terms apply to them.
