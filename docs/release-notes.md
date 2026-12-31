**Subtitles on top of each other, messages that scroll and novels that fill a page: every sentence now keeps its translation.**

- **Sentence by sentence.** Until now the whole box was translated anew whenever a sentence joined or left it, and at a quick pace that was rarely finished. Now what still stands there keeps its translation, and only what is new is translated. In a box of three rows with a new message about every two and a half seconds, 83 % of the messages on the screen have their translation on display; before, it was 50 %. The time without any translation fell from 30 to 3 %.
- **Repaired: short lines in another colour could be missed.** Some games give every character a colour of their own. 0.3.0 noticed a short line in a new colour up to three seconds late, or not at all. Now text is found whatever its colour.
- **3D games.** In a running first-person game with subtitles on the moving scene, 39 of 40 lines were right to the letter (before: 37), with several subtitles on top of each other 34 of 40 (before: 27).
- **A little quicker.** The first words stand there after 0.9 seconds instead of 1.0, the whole translation after 1.5 instead of 1.6: medians of 160 lines each, measured in turn on the same evening.
- **Repaired: the translation could go away for a moment while you choose an answer.** A light passing behind the speaker's name can change a letter of it, and the program took that for another text. Sixty recorded choices, each played back at five speeds of reading: it happened 18 times with 0.3.0, and not once now.
- Repaired: something bright beside the text box, such as a lamp or an ornament, could make several messages count as answers to choose from.
- Messages without full stops stay in rows of their own instead of running together.
- A full stop that appears a moment after the words is no longer overlooked.

**To start:** unpack `LocalTongue-0.4.0-win-x64.zip`, open `LocalTongue.exe`, press **Download** once (1.35 GB), then <kbd>Alt</kbd>+<kbd>1</kbd> in the game and draw a frame around the dialogue. Windows may show a blue warning, because the program is not signed: *More info → Run anyway*.

**To update:** delete the old folder and unpack the new one. Settings, names and models are kept elsewhere and stay.

这一版主要改进“旧句子还在、新句子又接上来”的情况：几条字幕上下叠在一起、战斗信息逐行滚动、小说式的文字写满整页。以前每多一句或少一句，整个框里的译文都会从头再来，节奏快时常常来不及译完；现在还在屏幕上的句子保留自己的译文，只翻译新出现的部分。用三行的信息框测试，大约每两秒半来一条新信息：屏幕上的信息有 83% 正显示着译文，以前是 50%；完全没有译文的时间从 30% 降到 3%。另外修复了一个问题：有些游戏给每个角色用不同颜色的文字，0.3.0 遇到新颜色的短句，可能晚三秒才发现，甚至漏掉；现在不管什么颜色都能及时发现。在一款正在运行的第一人称 3D 游戏里，字幕叠在活动画面上，40 句里有 39 句一字不差（以前 37 句）；几条字幕叠在一起时是 34 句（以前 27 句）。速度也快了一点：一句话显示完 0.9 秒后开始出译文，1.5 秒译完，0.3.0 在同一个晚上测得 1.0 秒和 1.6 秒。选择回答时，译文也不会再突然消失一下：说话人名字后面有光经过，名字可能被认错一个字母，以前程序会把整段文字当成新的；60 个录下来的选择场景，按五种识别速度各放一遍，0.3.0 出现 18 次，现在一次也没有。还修复了几处小问题：对话框旁边有明亮的东西（比如灯或装饰）时，几条信息可能被误当成选项；没有句号的信息现在各占一行，不再连成一句；比文字晚一点出现的句号不会再漏掉。更新时删掉旧文件夹、解压新的即可，设置、人名和模型都会保留。[中文说明](https://github.com/pixelotter-581/LocalTongue/blob/main/README.zh-CN.md)

The zip was built by GitHub from the source of this version; `gh attestation verify` confirms it.
