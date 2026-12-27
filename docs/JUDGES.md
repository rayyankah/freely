# Five minutes with Freely

**Freely makes anonymous surveys that Deaf people can answer in ASL.** The organisation gets the words, and nobody there sees the face.

## 1. Answer the sample survey (3 minutes)

1. Open the live link from the submission form and press **Answer the sample survey**, or choose an answer to the question on the start page. The library in it is made up.
2. Question 1 is a choice. Question 2 is open: press **Answer in ASL**.
   - The first time, the page says who gets your video and asks you to agree. Then the camera turns on. The microphone never does. Press **Start signing**, sign an answer, and press **Done signing**. The words appear while you sign.
   - If you opened the link from the submission form, the camera works at once. If the page asks for a passcode, it is in that form too. It keeps strangers from using up the reading credit.
   - If you have no camera, press **Watch a sample answer**. Sign-Speak's avatar signs an answer into the same live call, and you watch it become words.
3. Check the words. Change any word, press **Sign it again**, or press **Watch these words in ASL** to have the avatar sign them to you. Then press **Use these words**, and the camera goes off.
4. Answer the rest. The summary marks words that could tell the library who you are. To see it, write "interpreter" or a name in an answer. Change the words or leave them, and press **Send my answers**.
5. The next page shows your words where your video would have been, everything the library got, and how many people have answered.

## 2. See what the organisation sees (1 minute)

Press **See what the library sees**. Six made-up answers and yours are mixed together in random order, with no times and nothing that shows whether an answer was signed or typed. Question 5 stays hidden, because fewer than five people answered it. Press **Watch in ASL** on any answer to see it signed by the avatar. At the bottom, press **Post the reply** and then **See it as someone who answered**.

## 3. Make your own survey (1 minute)

Press **Make a survey**, say who is asking, choose one of the ready-made surveys or write your own questions, and press **Make the survey**. You get a link and a QR code to send out. Scan the code with your phone and answer: the count on the first screen goes up by itself. The avatar signs the questions by itself. You can't read anything until enough people have answered and you press **Close the survey and read the answers**. After that, you can reply to everyone.

## What to look for in the code

- `src/live/call.ts`: the WebRTC call to Sign-Speak, with continuous lock-in, the read-back avatar in the same call, and hands-free start.
- `shared/rules.ts`: the rules that keep answers anonymous, with tests in `tests/rules.test.ts`.
- `shared/clues.ts`: the plain rules that find words that could name a person. They run in the browser.
- `tests/app.test.ts`: tries to find out who wrote an answer by reading the results before and after it.
- `server/app.ts`: the server mints a client secret per call; the secret key never reaches the browser, and the video never reaches the server.
- `tools/flow-check.mjs`: walks through the whole job in a browser and checks what each screen does.
