**Shorter waits in the middle of a conversation, and fewer misread letters in English games.**

- **The longest waits are much shorter, above all on weak laptops.** Until now the translation engine often had to read the conversation once more: soon after somebody new had spoken, and when the program had learned a name in between. The next line had to wait for that. Now what has been read stays as it is, and a name that can no longer be seen in the conversation comes with the line that mentions it. Measured with the whole program, each version twice, in turn:

  | Longest wait for the first words of a translation | 0.5.0 | 0.5.1 |
  |---|---|---|
  | Ordinary laptop, 40 lines in quick succession | 2.8 and 2.7 s | 1.8 and 1.9 s |
  | Weak laptop, simulated, 24 lines | 5.8 and 4.5 s | 2.5 and 2.5 s |
  | The same while something else keeps half of its processor busy | 9.7 and 8.0 s | 7.4 and 7.6 s |

  On average the first words come a little sooner too: after 0.9 instead of 1.1 seconds, and on the simulated weak laptop after 1.7 instead of 2.1. When half of its processor is busy, it cannot keep up with every line; what has gone from the screen is then left out if newer lines are waiting. That happened to 2 of 24 lines, with 0.5.0 to 8 and 9.
- **A slow computer finishes what it has begun.** When the game had moved on, a translation that took longer than five seconds was given up. On a slow computer that is almost every line, so bubbles came up and vanished half done. Now every line that has been begun is finished; if there is no time for all, whole lines are left out instead.
- **Fewer misread letters in English games.** Snow, sparks or stars right above a letter were taken for an accent: "mè" for "me". Most of them were put right a moment later, but then the translation began again, and some stayed wrong. Once the lines so far show that the game is in English, such a letter is read without the accent. Words with a capital letter are left alone, so names such as "Zoë" keep theirs. In 1,200 English lines over moving scenes, 36 letters had a wrong accent before and 7 have one now.
- **Fixed:** after a name had been corrected by hand, the next line could, rarely, show the translation engine's own instructions in place of a translation.
- **Correction to the notes of 0.5.0:** the times given there are those of the translation engine alone. The whole program also has to notice and read the text. On the four small cores that stand in for a weak laptop, the first words now come after 1.7 seconds on average and the whole line after 3.1. Nobody has tried it on a real weak laptop yet, so reports are welcome.
- Everything else is as in [0.5.0](https://github.com/pixelotter-581/LocalTongue/releases/tag/v0.5.0), the version that brought the see-through bubbles.

**To start:** unpack `LocalTongue-0.5.1-win-x64.zip`, open `LocalTongue.exe`, press **Download** once (1.35 GB), then <kbd>Alt</kbd>+<kbd>1</kbd> in the game and draw a frame around the dialogue, including the speaker's name. Windows may show a blue warning, because the program is not signed: *More info → Run anyway*.

**To update:** delete the old folder and unpack the new one. Settings, names and models are kept elsewhere and stay.

对话中途的等待明显缩短，英文游戏里认错的字母也更少了。以前翻译引擎常常要把对话重读一遍：有新人物开口之后不久会这样，程序中途记住一个人名时也会这样，下一句只能等它读完。现在读过的内容保持不变，对话里已经看不到的人名，会随着提到它的那一句一起告诉模型。用整个程序和 0.5.0 轮流各测两遍，译文最早出现的几个字，等得最久的一次：普通笔记本上连续快速出现 40 句时，从 2.8 秒和 2.7 秒降到 1.8 秒和 1.9 秒；在代替低配笔记本的四个小核心上，24 句里从 5.8 秒和 4.5 秒降到 2.5 秒和 2.5 秒；如果这四个小核心还有一半被别的程序占满，从 9.7 秒和 8.0 秒降到 7.4 秒和 7.6 秒。平均也快了一点：普通笔记本从 1.1 秒降到 0.9 秒，四个小核心上从 2.1 秒降到 1.7 秒。一半核心被占满时来不及翻译每一句，已经从画面上消失的句子，如果后面还有新的在等，就会跳过：24 句里跳过 2 句，0.5.0 跳过 8 句和 9 句。在慢的电脑上，开始翻译的句子现在都会译完。以前只要游戏已经往下走，翻译超过五秒就放弃；慢的电脑几乎每句都要更久，结果气泡刚出来、译到一半就消失。现在来不及时，跳过的是还没开始的整句。英文游戏里，雪花、火星、星光正好落在字母上方时，以前会被当成重音符号，把 me 认成 mè，多数随后会改正，但翻译要重新开始，有些就一直错着；现在只要前面几句能看出游戏是英文的，就按没有重音的字母来认；带大写字母的词不改，所以 Zoë 这样的名字保持原样。在动态画面上的 1200 句英文里，多出重音的字母从 36 个减到 7 个。另外修正了一个很少见的问题：手动改过人名之后，下一句显示的有可能不是译文，而是翻译引擎自己的指令。更正：0.5.0 的说明里给出的是翻译引擎单独的用时，整个程序还要先发现并认出画面上的文字；在四个小核心上，现在平均 1.7 秒出现译文的头几个字，3.1 秒显示完整句。还没有在真正的低配笔记本上试过，欢迎反馈。其余和带来半透明气泡的 [0.5.0](https://github.com/pixelotter-581/LocalTongue/releases/tag/v0.5.0) 一样。更新时删掉旧文件夹、解压新的即可，设置、人名和模型都会保留。[中文说明](https://github.com/pixelotter-581/LocalTongue/blob/main/README.zh-CN.md)

The zip was built by GitHub from the source of this version; `gh attestation verify` confirms it.
