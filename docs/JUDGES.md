# Five minutes with Freely

Freely is for anonymous surveys that people can answer in ASL. The organisation gets the text and never sees the video.

## 1. Answer the demo survey (3 minutes)

1. Open the live link from the submission form and press **Try the demo**. The survey has three questions and belongs to a fictional library.
2. Question 1 is a choice. On question 2, press **Answer in ASL**.
   - The page says where your video goes and asks you to agree. Then the camera turns on, and the microphone stays off. Press **Start signing**, sign an answer, and press **Done signing**. The words can take up to ten seconds to appear.
   - The link from the submission form opens the camera at once. If the page asks for a passcode, it is in that form too. It keeps strangers from using up the reading credit.
   - Without a camera, press **Watch a demo answer**. Sign-Speak's avatar signs into the same live call, and IRIS 5 reads it.
3. Check the words. You can change them, press **Sign again**, or press **Watch it in ASL** to have the avatar sign them back. Then press **Save answer**, and the camera goes off.
4. After question 3 you see your answers once more. Freely marks words that could tell the library who you are, such as "interpreter" or a name. Change them or leave them, and press **Send**.
5. You see your answer among the six others. The mark on it goes away, and nothing on the page shows which one is yours. Below it, the library replies in ASL.

## 2. See the library's page (1 minute)

Press **Open the library's page**. The answers have no dates, and nothing shows whether one was signed or typed. **Watch in ASL** has the avatar sign any answer. At the bottom you can write a different reply, press **Post the reply** and then **See the reply**.

## 3. Make your own survey (1 minute)

Press **Make a survey**, fill in your organisation, choose a ready-made survey or write your own questions, and press **Make the survey**. You get a link and a QR code. Scan the code with your phone and answer: the count on the first screen goes up. The avatar signs the questions within about a minute. You can read the answers after enough people have answered and you press **Close and read answers**.

## What to look for in the code

- `src/live/call.ts`: the WebRTC call to Sign-Speak, with continuous lock-in, the read-back avatar in the same call, and hands-free start.
- `shared/rules.ts`: the rules that keep answers anonymous, with tests in `tests/rules.test.ts`.
- `shared/clues.ts`: the plain rules that find words that could name a person. They run in the browser.
- `tests/app.test.ts`: tries to find out who wrote an answer by reading the results before and after it.
- `server/app.ts`: the server asks for a client secret per call. The secret key never reaches the browser, and the video never reaches the server.
- `tools/flow-check.mjs`: walks through the whole job in a browser and checks what each screen does.
