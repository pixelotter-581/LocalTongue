**The translation now stands in the game itself.** The original letters are taken out of the picture and the translation takes their place, in the game's own colour and size. See-through dialogue boxes no longer get a plate. If you prefer the plate, choose it in the settings.

- **See-through boxes are read much better.** Tried with the sample games of Ren'Py and TyranoScript in five languages: names are kept apart from the text, first letters such as 一 are no longer lost, the picture behind the box is no longer read as letters, and buttons like “Save” and “Skip” stay out of the translation.
- **Pixel games in the style of RPG Maker:** the white border of the window and the small arrow for the next page stay whole, and the letters no longer leave a shadow behind the translation.
- **“You were right” – said to him or to her?** For Russian, Ukrainian, Polish, Czech, Spanish, Portuguese, Italian, French and Arabic the program now works out who is spoken to. Tell it on the page *Names* who is a woman and who is a man. The main character has an entry of their own there, because they often speak without a name.
- **People who are only talked about get their name translated, too**, instead of standing in Latin letters in the middle of a Chinese or Russian sentence.
- Menus: more words that all games share, partly taken from Ren'Py's official translations; lists of languages are translated properly; headings and entries keep their size, their place and their common edge, and paragraphs begin where the original began.
- A correction on the page *Names* takes effect at once: the line on display is translated again, and lines that come up a second time no longer return with the old name.
- After a restart the program still knows which game the frame belongs to, and with it the names. Before, they were neither used nor added to until you framed the text again.
- “Me” and “You” as speakers are translated as such.

**To start:** unpack `LocalTongue-0.2.0-win-x64.zip`, open `LocalTongue.exe`, press **Download** once (1.35 GB), then <kbd>Alt</kbd>+<kbd>1</kbd> in the game and draw a frame around the dialogue. Windows may show a blue warning, because the program is not signed: *More info → Run anyway*.

**To update:** delete the old folder and unpack the new one. Settings, names and models are kept elsewhere and stay.

译文现在直接融进游戏画面：原文的字会被抹掉，译文按游戏自己的颜色和字号出现在原处，半透明的对话框不再垫底板（喜欢底板的可以在设置里选回来）。半透明对话框的识别好了很多，“存档”“快进”之类的按钮不会混进译文。RPG Maker 那类像素游戏的白色边框和翻页箭头会保持完整，译文后面也不再留下原文的阴影。译成俄语、波兰语、西班牙语等语言时，程序会判断每句话是对谁说的，还可以注明主角是男是女，男女用词更准。只在对话里被提到的人，名字也会翻译。在“这个游戏里的人名”里改了译名，当前这一句会立刻重译。重新打开程序后会记得框选的是哪个游戏，人名接着用。更新时删掉旧文件夹、解压新的即可，设置、人名和模型都会保留。[中文说明](https://github.com/pixelotter-581/LocalTongue/blob/main/README.zh-CN.md)

The zip was built by GitHub from the source of this version; `gh attestation verify` confirms it.
