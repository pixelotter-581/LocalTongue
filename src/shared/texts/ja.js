// 日本語
export default {
  'lang.game': 'ゲームの言語', 'lang.mine': '自分の言語', 'lang.auto': '自動で判別', 'lang.found': '判別結果：{name}',
  'text.title': '画面の文字', 'text.about': 'セリフが出る場所を一度だけ枠で囲んでください。新しいセリフが出るたびに翻訳されます。',
  'text.frame': '文字を囲む', 'text.again': '囲み直す', 'text.on': '囲んだ範囲を見ています', 'text.off': '一時停止中', 'text.stop': '一時停止', 'text.start': '再開',
  'voices.title': '音声', 'voices.about': 'パソコンで再生中の音を聞き取り、ムービーやボイスに字幕を付けます。', 'voices.on': '音声を聞き取っています', 'voices.off': 'オフ', 'voices.hearing': '誰かが話しています…',
  'voices.get': 'ダウンロード（{size}）', 'voices.unsupported': '音声認識モデルは{name}に対応していません。画面の文字は翻訳できます。',
  'screen.title': '画面全体を一度だけ', 'screen.about': 'メニュー、手紙、アイテム一覧などに。もう一度キーを押すと閉じます。', 'screen.go': '画面を翻訳', 'screen.nothing': 'この画面には翻訳する文字が見つかりませんでした。',
  'setup.title': 'ダウンロードは一度だけ。あとはすべてこのパソコンの中で動きます', 'setup.about': '翻訳モデルを一度だけダウンロードします（{size}）。そのあとはインターネット接続もアカウントもキーも要りません。', 'setup.where': '保存先：{folder}。不要になったら、このフォルダーを削除するか、設定から削除できます。', 'setup.go': 'ダウンロード（{size}）', 'setup.cancel': 'キャンセル',
  'setup.left': '{done} / {total} · {speed}/秒 · 残り約{time}', 'setup.starting': '速いダウンロード元を探しています…', 'setup.checking': 'ファイルを確認しています…',
  'status.setup': 'モデルが必要です', 'status.loading': 'モデルを読み込んでいます…', 'status.ready': '準備完了', 'status.failed': '翻訳エンジンを起動できません', 'status.hidden': '一時停止中', 'status.retry': 'もう一度試す',
  'lines.title': 'セリフの記録', 'lines.empty': '翻訳したセリフはここに残り、あとから読み返せます。', 'lines.copy': 'コピー', 'lines.clear': '消去', 'lines.voice': '音声',
  'names.title': 'このゲームの名前', 'names.about': '話し手は自動で追加されます。訳し方を一度直せば、次からその表記になります。性別を指定すると、性別で言葉が変わる言語で役に立ちます。', 'names.empty': '話し手はまだ見つかっていません。', 'names.f': '女性', 'names.m': '男性', 'names.unknown': '未指定', 'names.you': 'あなた（主人公）', 'names.terms': '決まった訳語', 'names.term': 'ゲーム内の語', 'names.as': '訳語', 'names.add': '追加', 'names.none': 'まず文字を囲んでください。名前はゲームごとに保存されます。',
  'set.title': '設定', 'set.looks': '表示', 'set.look': '訳文', 'set.bubble': '原文の上の吹き出し', 'set.blend': '原文に重ねる（ゲームの色）', 'set.plate': '原文に重ねる（暗い背景）', 'set.below': '原文の下', 'set.bubbleBack': '吹き出しの背景の濃さ', 'set.bubblePace': '吹き出しの表示時間', 'set.textSize': '文字の大きさ', 'set.subSize': '字幕の大きさ', 'set.subBack': '字幕の背景の濃さ', 'set.showOriginal': '字幕の上に原文も表示する',
  'set.keys': 'キー', 'set.key.frame': '文字を囲む', 'set.key.screen': '画面を翻訳', 'set.key.voices': '音声のオン／オフ', 'set.key.hide': '一時停止して隠す／再開', 'set.key.press': 'キーを押してください…', 'set.key.taken': 'このキーは別のプログラムが使っています。', 'set.key.none': 'なし',
  'set.engine': 'エンジン', 'set.threads': 'CPUのスレッド数', 'set.threads.auto': '自動（{n}）', 'set.recordings': '録画や配信にも訳文を映す', 'set.recordings.note': 'プログラムが自分の訳文を読まないように、訳文は囲んだ範囲の横に表示されます。', 'set.ui': 'この画面の言語', 'set.models': 'ダウンロードしたモデル', 'set.delete': '削除（{size}）', 'set.delete.sure': 'もう一度押すと削除します', 'set.folder': 'データフォルダーを開く', 'set.about': 'このプログラムについて', 'set.about.text': 'LocalTongue {version}。GPL-3.0で公開されている自由ソフトウェアです。見聞きした内容がこのパソコンの外に出ることはありません。', 'set.close': '閉じる',
  'pick.title': 'セリフが出る場所をドラッグして囲んでください', 'pick.note': '話し手の名前も枠に入れてください。Escで取り消し。', 'pick.other': 'この文字は枠を描いたウィンドウとは別のウィンドウにあるので、翻訳していません。翻訳するには、ここで枠を描き直してください。',
  'error.capture': '画面を読み取れませんでした：{message}', 'error.reader': '文字と音声を読み取る部分が何度も停止しました。プログラムを起動し直してください。', 'error.close': '閉じる', 'keys.hint': 'ゲームはボーダーレスかウィンドウモードがおすすめです。',
};
