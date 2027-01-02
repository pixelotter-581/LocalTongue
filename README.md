<p align="center"><img src="assets/icon.svg" width="72" alt=""></p>
<h1 align="center">LocalTongue</h1>
<p align="center">Play games in your language. Translates the text on screen <b>and the voices</b>, on your own computer.</p>
<p align="center"><b>English</b> · <a href="README.zh-CN.md">简体中文</a></p>

![A Japanese conversation in a game that does not wait: above the text, every line gets a bubble with its English translation and the speaker's name, and the next one pushes it up](docs/demo.webp)
<sub>Recorded in real time on a laptop without a separate graphics card.</sub>

- **Free, no account, no key, no cloud.** One download, then it works without internet. Nothing you see or hear leaves your computer.
- **Dialogue in bubbles, so that you never have to wait.** Draw a frame around the text box once. Every line then gets a see-through bubble just above the text, with the speaker's name in front, and the original stays visible. The next one pushes it up a little, and it fades once there was time to read it. A translation may come when its line has already gone, so scenes that do not wait for you stay readable. Where the bubbles stand, how large and how dark they are and how long they stay is up to you (*Settings → Appearance*). While you play nothing moves them: every click goes through them to the game.
- **Or in place of the text.** If you prefer that, the original letters disappear from the picture and the translation stands there instead, in the game's own colour and size. Answers to choose from are translated one by one, and you still see which one is selected. Novels that fill the whole page are shown this way by themselves.
- **Voices and cutscenes.** Listens to the sound your computer plays and subtitles what is said, also over music. People who answer each other quickly get a bubble each, but without a name: the sound does not tell who is speaking.
- **It knows who is talking to whom.** “You were right” sounds different to a woman than to a man in many languages. Who speaks, who is spoken to and the lines before go into the translation, and names stay the same throughout a game.
- **No graphics card needed.** It runs on two to four processor threads at low priority, so the graphics card stays free for the game.

## Download

1. Get `LocalTongue-…-win-x64.zip` from the [releases](../../releases) and unpack it anywhere.
2. Start `LocalTongue.exe`. The first time, press **Download**: this fetches the translation model (1.35 GB) from its publisher.
3. Start your game in borderless or windowed mode and press <kbd>Alt</kbd>+<kbd>1</kbd>. Draw a frame around the place where the dialogue appears, including the speaker's name. That's all.

Windows 10 (2004 or later) or 11, 64-bit, 8 GB of memory. To remove the program, delete its folder and `%LOCALAPPDATA%\LocalTongue`, where models, settings and names are kept. There is no installer, and nothing else is left behind. To free only the space of the models, use the settings.

The program is not signed, because certificates cost money. Windows may therefore show a blue warning at the first start: *More info → Run anyway*. The programs inside, Electron and llama.cpp, are the unchanged files of their projects; everything written for LocalTongue is readable JavaScript in `resources/app`.

## Keys

| Key | What it does |
|---|---|
| <kbd>Alt</kbd>+<kbd>1</kbd> | Frame the dialogue |
| <kbd>Alt</kbd>+<kbd>2</kbd> | Translate the whole screen once: menus, letters, item lists. Again to close |
| <kbd>Alt</kbd>+<kbd>3</kbd> | Voices on or off (the speech model, 438 MB, is fetched the first time) |
| <kbd>Alt</kbd>+<kbd>`</kbd> | Pause and hide everything, or continue |

All keys can be changed in the settings.

![A choice in a dialogue, translated in place of the text, before and after: every answer stays in its row](docs/choices.jpg)

![A title screen before and after](docs/screen.jpg)

![The main window](docs/window.png)

## Languages

| | Languages |
|---|---|
| **Into** | English, Chinese (simplified, traditional), Japanese, Korean, Russian, Spanish, Portuguese, German, French, Italian, Polish, Turkish, Dutch, Czech, Hungarian, Ukrainian, Vietnamese, Indonesian, Arabic, Thai |
| **From text on screen** | English, Chinese, Japanese, Korean, Russian, Ukrainian and languages with Latin letters |
| **From voices** | English, Chinese, Japanese, Korean, Spanish, Portuguese, German, French, Italian, Polish, Dutch, Vietnamese, Arabic |

The window itself speaks English, Chinese (simplified, traditional), Japanese, Korean, German, French, Spanish, Portuguese, Russian, Italian and Polish. Most of these texts were written by an AI and not yet read by native speakers; [corrections](CONTRIBUTING.md) are welcome.

## How good, how fast

Measured on a laptop with a Core i5-1340P (2023) and no separate graphics card, next to an animated test scene that kept its 60 frames per second:

| | Result |
|---|---|
| **Text recognition** | test scene: 179 of 181 lines right to the letter, in five languages, in boxes, on glass and straight on a moving picture. Two visual novels with see-through boxes: 180 of 191, in English, Chinese, Japanese, Korean and Russian. These recordings also served to improve the program, so expect a little less elsewhere |
| **Answers to choose from** | in 1,344 test pictures in seven languages, drawn from the texts of open-source games: 91 % told apart exactly right where a pointer marks the selected answer, 95 % with a bar behind it, 84 % with another colour. Of 840 pictures of plain dialogue six were taken for a choice. In the running program, on a moving picture and on glass, all 70 were told apart |
| **Dialogue** | first words 0.9 seconds after the line has finished appearing, complete after 1.5 seconds (medians of six runs with 40 lines), nine of ten within 2.1. In a running 3D game with its subtitles on the moving scene: 39 of 40 right to the letter, first words after 1.4 seconds, complete after 1.8; one very short line had gone before its translation was complete |
| **Weak laptop, simulated** | the whole program on only the four small cores of the same processor, as a stand-in for a cheap laptop: first words 2.1 seconds after a line is complete, the whole line after 3.5 (medians of 24 lines). When somebody new has joined the conversation, one line in ten or so can take 9. Not tried on a real one yet |
| **Scenes that do not wait** | 24 lines of game dialogue each, put into Chinese, and a reader who takes one translation after the other at the speed of film subtitles. If the next line comes when a voice would have finished this one (every 4 seconds in English, every 7.9 in Japanese), all 24 can be read to the end in English and 23 in Japanese; in place of the text, as before version 0.5, it was none and 6. If somebody clicks on half a second after each line, that is more than this laptop can translate: 17 and 9 can be read then, in place of the text none |
| **Sentences that stay while others join them** | in place of the text, in a box of three rows with a new message about every two and a half seconds, 83 % of the messages on the screen have their translation on display; with version 0.3 it was 50 %. In the 3D game with several subtitles on top of each other, 34 of 40 were right to the letter and 35 translated completely before they had gone; with version 0.3 it was 27 and 27 |
| **Voices** | the subtitle begins about a second after the sentence and is complete after 1.6 (median), after a very long sentence up to 4. Of 803 lines of the adventure game [Flight of the Amazon Queen](https://www.scummvm.org/games/) in English, German and French, 665 were understood completely; in its introduction, with music and shots, 28 of 30 in English, 25 in German, 19 in French. In three quick conversations from that game all 82 subtitles stayed until somebody who takes one after the other at the speed of film subtitles had read them; with version 0.4 it was 64 of 83. In the films [Sintel](https://durian.blender.org/) and [Tears of Steel](https://mango.blender.org/) it was 70 of 98. What is missed is mostly shouting in the middle of loud action |
| **Whole screen** | read after 3 to 4 seconds; usual menu words appear at once, a page with 21 texts, among them a letter, is complete after 13 to 15 |
| **Memory** | 2 GB, with voices 2.5 GB, as the Task Manager shows it; none on the graphics card |
| **Endurance** | one hour of dialogue and voices without a fault, none of 699 lines overlooked, memory use level after the first quarter of an hour |
| **Translation** | COMET-22 score 85.7 of 100 for 360 lines of game dialogue from English into Chinese, Japanese, Russian, German, Spanish and Polish, against the human translations. Beside Google Translate, on 156 new lines of game dialogue put into Chinese and judged by an AI that did not know which was which (31 December 2026; Google was given the exact text, LocalTongue had to read it from the screen): from English no difference shows (24 lines better, 31 worse, 53 alike), from Japanese Google does better (9 better, 21 worse, 18 alike) |
| **Men and women** | “You were right” sounds different in Russian or Polish when a woman hears it. Of 20 such sentences in English 19 or 20 come out right once you have told the program who is a woman; before version 0.2 it was 15. Japanese, Korean and Chinese often leave out “I” and “you”: in nine test scenes, put into Polish and Russian, 284 of 287 verbs of the main character were right, 127 of 147 in what others said to her or him, and 149 of 164 in what others said about themselves |
| **Context** | of 20 sentences that are easily misunderstood on their own, 17 come out right in Chinese if the program knows the lines before and who is speaking, 14 if it does not. Judged without knowing which was which |

So far it has been tried with two games from Steam, a visual novel and a first-person game, with an adventure game with voices in ScummVM, with the sample games of the visual novel engines Ren'Py and TyranoScript, with the test game of EasyRPG (RPG Maker 2000, pixel letters), and with the stand-in game in this repository; always on one display, scaled to 100 or 125 %. Reports on other games are welcome, best with a picture of the dialogue box.

What it does badly, so that you know: very short lines without context ("Move out!") are sometimes misunderstood; figures of speech are often taken word for word; decorated or handwritten typefaces are hard to read; vertical text is not read; songs are caught only in part; people who talk at the same time end up in one subtitle; answers to choose from can be missed where only a similar colour marks the selected one; a Windows notification that lies over the frame is read along, and so is writing in the scene, such as a sign, that comes to rest inside it; a page full of text that appears all at once takes about three seconds to read; where the lines of several people stand below each other, only the first name is recognised as the speaker. Games that run in *exclusive* full screen cover the translations; choose borderless.

## Is this allowed in online games?

LocalTongue reads the screen and the sound like a recording program does. It does not touch the game's files or memory and sends it no input. It cannot promise what an anti-cheat system or the rules of a particular game make of any overlay; if your account matters to you, check the rules first.

## How it works

```
screen ─► letters changed? ─► text recognition ──┐
          PP-OCR, ONNX Runtime                   ├─► translation ─► overlay
sound ──► somebody speaking? ─► speech to text ──┘   Hy-MT3 1.8B
          Silero VAD            Cohere Transcribe    llama.cpp
```

- After the first reading the program knows the colour of the text and watches only pixels of that colour. So it notices that a line is finished even while the picture behind it moves. Text in another colour is found by its edges: letters have many, and they stay where they are while the scene moves on.
- Where sentences stay while others join them, such as subtitles on top of each other, the messages of a battle or novels that fill a page, each one keeps its translation. Only what is new is translated.
- A choice is recognised by its numbers, by a pointer, a colour or a bar on one of the rows, or by the selection moving on. Each answer is then translated on its own. A bubble lists them in the order of the game; in place of the text each one stays in its row. The game's pointer is left standing in the picture.
- Once a line is shown, several pictures of it are combined into one in which only what stands still is left, and that one is read as well. It mends letters that a passing light had spoiled.
- In bubbles every line is translated, one after the other, even if the game has moved on meanwhile. Only whoever leafs through the text gets not all of it: what has been gone for more than five seconds is left out if newer lines or a menu are waiting. A bubble stays for one second and one more for every six Chinese or twelve Latin letters, counted one bubble after the other, because nobody reads two at once. While its line still stands in the game it only becomes fainter. A place of your own for them counts for every game and for voices as well; it is kept as a share of the screen, so it fits another resolution too.
- The dialogue is sent to the model as a running script. The engine keeps what it has already read, so ten earlier lines cost nothing extra. When the script gets too long, the oldest lines are dropped, and the rest is moved in the engine's memory instead of being read again. If somebody new has to be listed at the top, the engine reads the new beginning in the pauses between the lines, and until then the old script goes on. Once a speaker's name has been translated, every answer starts with it.
- For languages that mark it, each line also says who is spoken to: “Mara (to Tom): You were right.” That is whoever is called by name, otherwise the last other person who spoke. The main character often speaks without a name: say once per game, on the page *Names*, whether that is a woman or a man, and the narration comes out right as well, also where the game leaves out “I”, as Japanese games mostly do.
- For a translation in place of the text, the letters are taken out of the captured picture, what was behind them is worked out from their surroundings, and the translation is set in front of that. While the scene moves, this is done anew about eight times a second, so you keep seeing the scene behind the translation.
- Voices stand in the middle of the stereo sound, music and effects are spread around them. The speech detector therefore also listens to what both channels have in common, and notices a shout in the middle of a battle. Sighs and laughter get no subtitle.
- A spoken line ends after a pause of a third of a second, so two people who talk in turn are kept apart. If somebody has only paused for breath, the pieces are joined again before they are translated.
- A short shout is easily heard in the wrong language. After a few lines the program knows which one is spoken and tells the speech model.
- Where a game speaks its lines aloud, the voice says what the framed text says. So speech gets a subtitle only if it comes long after the line appeared, or if there is no text.
- Repeated lines come from memory, without calculation. Words that all menus share, such as “New Game”, come from [a small table](src/shared/menu.js): standing alone they are easily mistranslated.
- When another window covers the game, its text is left alone, but only if Windows has named the game's window for certain; in doubt the program rather translates too much. JavaScript cannot ask Windows which window lies where; a short PowerShell command does. The program uses [two such commands](src/main/system.js) in all.
- The overlay is left out of screen captures, so the program never reads its own translation. If you want it in your stream, there is a setting; the translation then appears beside the frame.

## From source

```
git clone https://github.com/pixelotter-581/LocalTongue
cd LocalTongue
npm install
npm run setup     # text recognition models and llama.cpp, from their publishers, checked by SHA-256
npm start
npm test
```

`npm run pack` builds the folder and the zip; the zips on the release page are built that way [by GitHub](.github/workflows/release.yml). `test/game` is a small stand-in for a game with typed-out dialogue, a menu and voices, made for testing. No bundler, no framework: about 6,900 lines of plain JavaScript.

## Licence

[GPL-3.0-or-later](LICENSE). The models and libraries have their own free licences, see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). LocalTongue is not connected with their publishers.
