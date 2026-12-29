**Voices are noticed more often, and the program is harder to confuse.**

- **Shouts in the middle of music and battle noise are noticed more often.** The program now also listens to the middle of the stereo sound, where voices usually stand. Of 98 lines in the films [Sintel](https://durian.blender.org/) and [Tears of Steel](https://mango.blender.org/) it understands 70, before 66.
- Sighs, laughter and stray syllables no longer get a subtitle.
- **Changed settings show at once.** The line on display follows a new language, size or style immediately, and the subtitle settings show a sample.
- <kbd>Alt</kbd>+<kbd>1</kbd> pressed twice no longer leaves a selection on the screen that cannot be closed. Cancelling a selection with <kbd>Esc</kbd> brings back the translation that was there before.
- A key that is held down counts once. Before, it switched on and off many times a second.
- Voices switched off in the middle of a sentence no longer show an error. Switched on and off quickly, they no longer leave the speech engine running in memory.
- Before the first download, the keys show the window with the **Download** button. Before, <kbd>Alt</kbd>+<kbd>3</kbd> fetched the speech model without asking.

**To start:** unpack `LocalTongue-0.2.1-win-x64.zip`, open `LocalTongue.exe`, press **Download** once (1.35 GB), then <kbd>Alt</kbd>+<kbd>1</kbd> in the game and draw a frame around the dialogue. Windows may show a blue warning, because the program is not signed: *More info → Run anyway*.

**To update:** delete the old folder and unpack the new one. Settings, names and models are kept elsewhere and stay.

这一版主要改进语音和操作。音乐声和打斗声里的喊话更容易注意到：拿两部短片试过，98 句台词听懂 70 句，之前是 66 句；叹气和笑声不再配字幕。改了语言、字号或样式，当前这一句会立刻更新，调整字幕设置时会显示一句示例。连按两次 Alt+1 不会再留下关不掉的选框，按 Esc 取消后，原来的译文会回来；按住快捷键不放只算一次。话说到一半时关掉语音不再报错，快速开关语音也不会让语音引擎一直占着内存。第一次下载模型之前按快捷键，会先打开主窗口，由你决定是否下载。更新时删掉旧文件夹、解压新的即可，设置、人名和模型都会保留。[中文说明](https://github.com/pixelotter-581/LocalTongue/blob/main/README.zh-CN.md)

The zip was built by GitHub from the source of this version; `gh attestation verify` confirms it.
