# Freely

Freely is a survey tool for the [IRIS 5 Hackathon](https://www.sign-speak.com/hackathon). You can answer in American Sign Language (ASL), and the people who run the survey get your words and never see your face.

Try it at [freely-alpha.vercel.app](https://freely-alpha.vercel.app). [docs/JUDGES.md](docs/JUDGES.md) is a five-minute tour.

![The end of the demo: the answer that was just sent stands among six others](docs/pictures/answers.jpg)

## Why I made it

In early 2026, the government of British Columbia ran an online survey about language services for deaf children. To answer it in ASL, you had to [book a video call](https://engage.gov.bc.ca/deafandhardofhearing/online-survey-asl-version/) with an interpreter and an official, who recorded it for up to 45 minutes. The same page asked people not to include anything that could identify them.

A signed answer can't be made anonymous by blurring it, because in ASL [the face is part of the grammar](https://par.nsf.gov/servlets/purl/10381432). So you either show your face to the people asking, or you write in English, which is a second language for many Deaf people.

I wanted to know whether British Columbia was unusual, so I looked at four public surveys from government bodies in Illinois, Minnesota and British Columbia that offer an ASL answer. In all four, the staff see the face of the person answering. Three of them promised anonymity, or asked people not to identify themselves, on the same page. The pages and what they say are in [docs/survey-audit.md](docs/survey-audit.md).

## What it does

If you are answering a survey:

![Question 2 of the demo, signed by the avatar, with the ways to answer beside it](docs/pictures/question.jpg)

1. You see each question and its choices in English, and signed by Sign-Speak's avatar.
2. You sign your answer to the camera, and the words appear while you sign. You can also type.
3. You check the words. You can change them, sign again, or have the avatar sign them back to you.
4. You see everything the organisation will get ([picture](docs/pictures/check.jpg)). Freely marks the words that could tell them who you are, such as "my interpreter" or a name, and you decide whether to change them.
5. You send it, and you see how many people have answered so far. In the demo you also see your answer among the others, the way the organisation gets it.
6. If the organisation replies, the reply appears on the same link, in English and in ASL.

If you run the survey, you start from a ready-made set of questions or write your own, and the avatar signs them. You send out a link, a message or a poster with a QR code. When enough people have answered, you close the survey, and only then can you read the answers. The avatar can sign any of them for you, you can download them, and you can reply to everyone.

## How it protects the person answering

- Freely doesn't save the video, and the video never passes through its server.
- The organisation has no way to get a video.
- Nobody can read any answers while the survey is open. If the organisation could look before and after you answer, it would know which words are yours. After it closes the survey, nobody can add an answer, and the survey can't be opened again.
- Even then, at least five people must have answered. The person who makes the survey can choose a number from 3 to 20. A question that fewer people answered stays hidden.
- Words that could point to you are marked before you send. The rules for this are in [shared/clues.ts](shared/clues.ts). They run in your browser and use no AI.
- The answers come in random order, without dates or times.
- The organisation isn't told which answers were signed. A team may have only one Deaf person.

The video does go to Sign-Speak, because its software does the reading. Sign-Speak's terms let it use what it receives to improve that software, and Freely says so and asks you to agree before the camera goes on.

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

`npm test` runs the unit tests. With the site running, `node tools/flow-check.mjs` walks through the whole job in a browser and checks what each screen does. `npm run readback` has the avatar sign 20 answers, reads them with IRIS 5, and counts which key words come through. On 27 December 2026, every key word came through in 13 of the 20 ([results](results/readback-iris.5.view.md)). An earlier run with another of Sign-Speak's avatars got 11 ([results](results/readback-iris.5.view-subject-2.md)). "Nobody told me the meeting was moved" came back as "There's no one for me to move." That is why people check the words before they send them. These clips were signed by an avatar, so the result doesn't show how well Deaf signers are read.

## Limits

- It reads ASL only, because that is what IRIS 5 reads.
- The reading makes mistakes, so the person who signed checks every answer.
- What you say can still give you away, as in any survey. Freely marks words with simple rules, so it misses some.
- An organisation could send in answers of its own until there are enough to read, and then it would know which ones are real. Freely can't tell.
- Whoever runs the server could read the stored answers. They have no names, dates or devices in them.
- I tested it with Sign-Speak's avatar as the signer. No Deaf signer has tested it yet, so I don't know how well it reads real answers.

## Licence

MIT. The signed clips in `public/asl/` are made with Sign-Speak's avatar, and Sign-Speak's terms apply to them.
