# Freely

**Anonymous surveys Deaf people can answer in ASL.** Freely reads each signed answer and turns it into words. The person checks the words. The organisation that runs the survey gets only the words, never the video.

Built for the [IRIS 5 Hackathon](https://www.sign-speak.com/hackathon) on Sign-Speak's API.

## Why

In ASL the face carries grammar, so a signed answer cannot be blurred. That is why answering a survey in ASL usually means showing your face to the people who run it. We looked at five public surveys from Deaf-serving government bodies that offer an ASL answer: all five take it on camera, in front of staff, and four of them promise anonymity, or ask for no identifying details, on the same page ([docs/survey-audit.md](docs/survey-audit.md)).

## What it does

**For the person answering**

1. Open the survey link and see the promise, signed and written.
2. Watch each question, signed by Sign-Speak's avatar.
3. Sign the answer to the camera. The words appear and lock in while you sign.
4. Check exactly what the organisation will get. Fix a word, sign again, or have the avatar sign the words back to you.
5. Send, and get a receipt that shows what was kept and what was not.
6. Come back later to the same link to see the organisation's reply.

**For the organisation**

1. Write the questions.
2. Have the avatar sign each one.
3. Share the link or the QR code.
4. Read the answers, which stay hidden until enough people have answered.
5. Watch any answer signed by the avatar, or download a CSV.
6. Post one reply that everyone can watch in ASL.

## The rules Freely keeps

- No video is kept. Freely never saves it, and the video never touches Freely's server.
- There is no way for anyone, including the organisation, to get a video.
- Results stay hidden until at least five people have answered (the owner can choose 3 to 20). A question that fewer people answered stays hidden too.
- Answers are shown in random order, with no dates or times.
- Nothing records whether an answer was signed or typed. In a team with one Deaf person, that alone would name them.
- The person who answered has the last word on every answer.

## How it uses Sign-Speak

| Step | Endpoint | Why |
|---|---|---|
| Questions, the promise and the reply, signed | `POST /v1/sign/generations` (`slg.3.md`, avatar `v2-subject-2`) | Signed versions without filming anyone |
| Live reading of the answer | `POST /v1/realtime/client_secrets`, then WebRTC to `POST /v1/realtime/calls` | Video goes from the browser straight to Sign-Speak; the server only mints a short-lived secret |
| Words while signing | `slr.model: iris.5.view`, `slr.interim.model: iris.5.glimpse`, `slr.continuous: true` | Phrases lock in as they settle, so the person sees the words form |
| Hands-free start and stop (optional) | `slr.sign_activity_detection` | Starts when the person signs toward the camera |
| The avatar signs the words back, in the same call | `slg` modality, `slg.render` | The signer checks the meaning in ASL, not only in English |
| Corrections | `POST /v1/feedback` | When the signer fixes a word, Sign-Speak gets the corrected words (never the video) |
| An answer signed for staff who prefer ASL | `POST /v1/sign/generations`, `GET /v1/sign/generations/{id}` | Staff can watch every answer in ASL, signed by a face that belongs to nobody |

The secret key stays on the server. The browser only ever holds a client secret for one call.

## Run it yourself

Needs Node 20 or newer and a Sign-Speak secret key.

```
npm install
copy env.example .env.local     (then put your key in it)
npm start                       builds the site and serves it at http://localhost:5180
```

Without Upstash settings, data goes to `.data/store.json`. On Vercel, add an Upstash Redis store from the Storage tab and set `SIGN_SPEAK_API_KEY`.

Other commands: `npm test` (unit tests, no network), `npm run typecheck`, `npm run check:key`, `npm run samples` (makes the sample's signed clips), `npm run readback` (the measurement below).

## Measurements

- `results/readback-iris.5.view.md`: 20 survey answers, signed by the avatar and read by IRIS 5, with the key words written down before the run. It shows what survives the trip from signing to words. It does not show how IRIS reads Deaf signers.
- `docs/survey-audit.md`: the five public surveys.

## Limits

- ASL only, because that is what IRIS 5 reads.
- The reading can be wrong, which is why the person checks every answer.
- The words themselves can give a person away, as in any survey.
- Tested so far with Sign-Speak's avatar as the signer, not with Deaf signers.
- Sign-Speak's terms let it use what it receives to improve its services. Freely says so before the camera starts.

## Licence

MIT. The signed sample clips in `public/asl/` were made with Sign-Speak's avatar (see `public/asl/manifest.json`); Sign-Speak's terms apply to them.
