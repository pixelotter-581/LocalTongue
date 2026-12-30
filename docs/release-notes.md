**Answers to choose from are translated one by one, and quick conversations get a subtitle for each person.**

- **Choices in a dialogue.** Until now, "Yes" and "No" or a list of answers were run together into one sentence, or the coloured answer was taken for the name of the speaker. Now each answer is translated on its own and stays in its row. The game's arrow, colour or bar still shows which one is selected, and the question above keeps its translation.
- **The scene stays visible behind the translation.** Until now a plain plate stood in front of a moving picture. Now the game's own picture goes on behind the translation, only without the original letters. The translation keeps the colour of the letters and their dark edge, and what is centred in the game stays centred.
- **First-person games.** The frame can now also be drawn while the game holds the mouse.
- **Voices: people who answer each other quickly rarely share a subtitle any more.** Of 803 lines of an adventure game in English, German and French, 84 did, before it was 398; with loud film music behind the voices 269 instead of 588. Half of the subtitles are complete after 2 seconds instead of 2.5 to 2.8. About as many lines are understood as before (665 and 677). Up to three subtitles can stand there at once.
- **Short lines are heard in the right language more often.** After a few lines the program knows which language is spoken. Before, a German "Danke." could come out as Japanese, or be left out because one of its words exists in your own language.
- **Whole screens** (<kbd>Alt</kbd>+<kbd>2</kbd>): lists, menus and item descriptions are told apart instead of being joined into one long sentence.
- **Other windows are left alone.** When you switch to the browser, the text there is no longer translated. A short note says so once. If Windows cannot say for certain which window the game is, nothing is left out.
- **Repaired: after a choice, the first line of every text could go missing.** This happened in 0.2.1 when the selection had been moved up and down.
- **The likeliest wording instead of drawing lots.** The program used to pick at random among several likely translations. Now it takes the likeliest one, which was also a little better on 2,100 lines from games.
- **Women and men in Japanese, Korean and Chinese games.** These languages often leave out "I". Once you have told the program whether the main character is a woman or a man, her or his own words now come out right in Russian, Polish and similar languages all the same: 248 of 249 verbs in nine test scenes. Before, about every fourth had the wrong ending.
- Translations hardly ever vanish for a moment in front of moving scenes any more, and text that is still there after a pause is translated again.
- The button bar of a visual novel (Back, Skip, Auto, Save …) is left out from the first line on, if it lies inside the frame.
- The first line in another script, for example a Korean line after an English title, is no longer missed.
- Bold type: the translation could appear with the colours of letters and ground swapped. Now they are told apart, also with a frame or a tight bar around the row.
- Very short names above the text, such as ミラ, are overlooked less often.
- Arabic runs from right to left in answers, menus and subtitles, too.
- The window shows where the models are kept, and the settings can delete them.

**To start:** unpack `LocalTongue-0.3.0-win-x64.zip`, open `LocalTongue.exe`, press **Download** once (1.35 GB), then <kbd>Alt</kbd>+<kbd>1</kbd> in the game and draw a frame around the dialogue. Windows may show a blue warning, because the program is not signed: *More info → Run anyway*.

**To update:** delete the old folder and unpack the new one. Settings, names and models are kept elsewhere and stay.

这一版主要改进对话选项和语音。以前“是”“否”或者一组回答会被连成一句话，带颜色的选项还会被当成说话人的名字；现在每个选项单独翻译，留在自己那一行，游戏的箭头、颜色或色条照样显示选中了哪一个，上面的问题也保留译文。画面在动时，以前译文后面会垫一块纯色底板，现在照样看得到游戏场景，只是抹掉了原来的字；译文沿用原文的颜色和深色描边，原文居中的译文也居中。第一人称游戏占用鼠标时，现在也能画框。两个人很快地一问一答时，很少再挤在同一条字幕里：用一款冒险游戏的 803 句英、德、法语配音测试，和别的句子共用字幕的从 398 句减少到 84 句（配上较响的电影音乐时从 588 句减少到 269 句），一半的字幕 2 秒内就显示完整，以前要 2.5 到 2.8 秒；听懂的句数和以前差不多（665 句，以前 677 句）。日语、韩语和中文常常省略“我”，译成俄语、波兰语等区分男女的语言时，主角自己说的话以前大约每四个动词就有一个弄错性别，现在九个测试场景的 249 个动词里只错了一个（先在“这个游戏里的人名”那一页选好主角是男是女）。听过几句之后，程序会知道说的是哪种语言，很短的句子不容易再听成别的语言。整屏翻译（Alt+2）能分清列表、菜单和物品说明，不会再连成一长句。现在总是取可能性最大的译法，不再在几种译法里随机挑选，在 2100 句游戏文字上测试也略好一些。切换到浏览器等别的窗口时，不再翻译那里的文字，并会提示一次；Windows 说不准哪个是游戏窗口时，则照常翻译。另外修复了 0.2.1 的一个问题：在选项之间来回移动之后，后面每段对白的第一行可能会漏掉。视觉小说文本框里那排小按钮（回退、快进、自动、保存等）从第一句起就不会再混进译文。粗体字的译文有时会把文字和底色弄反，现在不会了。主窗口会显示模型放在哪里，设置里可以删除模型。更新时删掉旧文件夹、解压新的即可，设置、人名和模型都会保留。[中文说明](https://github.com/pixelotter-581/LocalTongue/blob/main/README.zh-CN.md)

The zip was built by GitHub from the source of this version; `gh attestation verify` confirms it.
