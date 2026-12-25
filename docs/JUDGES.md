# Five minutes with Freely

**Freely makes anonymous surveys that Deaf people can answer in ASL.** The organisation gets the words, and nobody there sees the face.

## 1. Answer the sample survey (3 minutes)

1. Open the live link from the submission form and press **Answer a sample survey**. The library in it is made up.
2. Question 1 is a choice. Question 2 is open: press **Answer in ASL**.
   - The camera turns on; the microphone never does. Press **Start signing**, sign an answer, and press **Done signing**. Words appear while you sign, and lock in as they settle.
   - If the page asks for a passcode, use the one in the submission form. It keeps strangers from using up the reading credit.
   - No camera? Press **Watch a signed sample answer**. Sign-Speak's avatar signs an answer into the same live call, and you watch it become words.
3. Check the words. Change any word, press **Sign it again**, or press **Watch it signed back** to have the avatar sign your words to you in ASL.
4. Answer the rest, read the summary, and press **Send my answers**.
5. The receipt shows your video tile replaced by "Your video was not kept", next to exactly what the library received.

## 2. See what the organisation sees (1 minute)

Press **See what the library sees**. Six made-up answers and yours are mixed together in random order, with no times and nothing that shows whether an answer was signed or typed. Question 5 stays hidden, because fewer than five people answered it. Press **Watch it in ASL** on any answer to see it signed by the avatar.

## 3. Make your own survey (1 minute)

Press **Make a survey**, keep the example questions or write your own, and press **Make the survey**. You land on the owner page with the link for respondents, a QR code, **Make the signed versions** (the avatar signs each question) and **Reply to everyone**. Results stay locked until enough people have answered.

## What to look for in the code

- `src/live/call.ts`: the WebRTC call to Sign-Speak, with continuous lock-in, the read-back avatar in the same call, and hands-free start.
- `shared/rules.ts`: the rules that keep answers anonymous, with tests in `tests/rules.test.ts`.
- `server/app.ts`: the server mints a client secret per call; the secret key never reaches the browser, and the video never reaches the server.
- `results/`: the read-back measurement and how it was made.
