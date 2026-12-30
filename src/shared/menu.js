// Words that the menus of nearly all games share. Standing alone they are easily mistranslated: はじめから is not
// "from the beginning" but "New Game", and an inventory is not a stock list. Looking them up also takes no time.
//
// One row per meaning, the languages in the order below, separated by " / ". The first spelling of a language is
// the one that is shown; the others, after "|", are only recognised. A spelling with two meanings is left to the model.
// The entries from "Q.Save" on largely follow Ren'Py's own translations of its standard screens, see THIRD-PARTY-NOTICES.md.
const ORDER = ['en', 'zh', 'zh-TW', 'ja', 'ko', 'de', 'fr', 'es', 'pt', 'ru', 'it', 'pl'];
const TABLE = `
New Game|Start New Game|Start a New Game / 新游戏|开始新游戏|新的游戏 / 新遊戲|開始新遊戲 / はじめから|最初から|初めから|ニューゲーム|最初から始める|新しいゲーム / 새 게임|새로운 게임|처음부터|새로 시작 / Neues Spiel|Neues Spiel starten / Nouvelle partie|Nouveau jeu / Nueva partida|Nuevo juego / Novo jogo / Новая игра / Nuova partita|Nuovo gioco / Nowa gra
Continue|Continue Game|Resume|Resume Game / 继续|继续游戏 / 繼續|繼續遊戲 / つづける|つづきから|続きから|続ける|コンティニュー|ゲームを続ける|ゲームを再開|再開|再開する / 계속하기|이어하기|이어서 하기|계속|게임 계속하기 / Fortsetzen|Spiel fortsetzen / Continuer|Reprendre|Reprendre la partie / Continuar|Continuar partida|Reanudar / Continuar|Continuar jogo|Retomar / Продолжить|Продолжить игру / Continua|Riprendi / Kontynuuj|Kontynuuj grę|Wznów
Start|Start Game|Play|Play Game / 开始|开始游戏 / 開始|開始遊戲 / スタート|ゲームスタート|ゲーム開始|ゲームを始める|はじめる|始める|開始 / 시작|게임 시작|시작하기 / Start|Spielen|Spiel starten / Jouer|Démarrer|Commencer / Jugar|Empezar|Comenzar / Jogar|Iniciar|Começar / Играть|Начать|Начать игру|Старт / Gioca|Inizia / Graj|Start|Rozpocznij
Load|Load Game / 载入|读取|加载|读档|读取进度|读取存档|载入游戏|加载游戏 / 載入|讀取|讀檔|讀取進度|載入遊戲 / ロード|ロードする / 불러오기|로드 / Laden|Spiel laden / Charger|Charger une partie|Charger la partie / Cargar|Cargar partida / Carregar|Carregar jogo / Загрузить|Загрузить игру / Carica|Carica partita / Wczytaj|Wczytaj grę|Załaduj
Save|Save Game / 保存|存档|保存游戏|保存进度 / 儲存|存檔|儲存遊戲|儲存進度 / セーブ|セーブする|保存 / 저장|저장하기|세이브 / Speichern|Spiel speichern / Sauvegarder|Enregistrer|Sauvegarder la partie / Guardar|Guardar partida / Salvar|Salvar jogo|Guardar / Сохранить|Сохранить игру / Salva|Salva partita / Zapisz|Zapisz grę
Save and Quit|Save & Quit|Save and Exit|Save & Exit / 保存并退出|存档并退出 / 儲存並離開|存檔並離開 / セーブして終了|保存して終了 / 저장하고 종료|저장 후 종료 / Speichern und beenden / Sauvegarder et quitter / Guardar y salir / Salvar e sair / Сохранить и выйти / Salva ed esci / Zapisz i wyjdź
Quick Save|Quicksave|Quick Saves / 快速存档|快速保存 / 快速存檔|快速儲存 / クイックセーブ / 빠른 저장|퀵 세이브 / Schnellspeichern|Schnellspeicherstände / Sauvegarde rapide|Sauvegardes rapides / Guardado rápido / Salvamento rápido / Быстрое сохранение|Быстрые сохранения / Salvataggio rapido|Salvataggi rapidi / Szybki zapis
Quick Load|Quickload / 快速读取|快速读档 / 快速讀取|快速讀檔 / クイックロード / 빠른 불러오기|퀵 로드 / Schnellladen / Chargement rapide / Carga rápida / Carregamento rápido / Быстрая загрузка / Caricamento rapido / Szybkie wczytywanie
Settings|Preferences|Prefs|Config / 设置|设定 / 設定 / 設定|コンフィグ|環境設定 / 설정|환경 설정 / Einstellungen / Paramètres|Réglages|Préférences|Préf. / Ajustes|Configuración / Configurações|Definições / Настройки / Impostazioni / Ustawienia|Preferencje
Options / 选项 / 選項 / オプション / 옵션 / Optionen / Options / Opciones / Opções / Опции / Opzioni / Opcje
Quit|Exit / 退出 / 離開|退出 / 終了|やめる / 종료|나가기|끝내기 / Beenden|Verlassen / Quitter / Salir / Sair / Выход|Выйти / Esci / Wyjdź|Wyjście|Zakończ
Quit Game|Exit Game|Leave Game / 退出游戏|结束游戏|离开游戏 / 離開遊戲|結束遊戲|退出遊戲 / ゲームを終了|ゲーム終了|ゲームを終了する|ゲームをやめる / 게임 종료|게임 종료하기|게임 끝내기 / Spiel beenden|Spiel verlassen / Quitter le jeu / Salir del juego / Sair do jogo / Выйти из игры|Выход из игры / Esci dal gioco / Wyjdź z gry|Zakończ grę
Main Menu / 主菜单 / 主選單 / メインメニュー / 메인 메뉴 / Hauptmenü / Menu principal / Menú principal / Menu principal / Главное меню / Menu principale / Menu główne
Return to Title|Back to Title|Return to Title Screen / 返回标题画面|返回标题|回到标题画面|回到标题 / 返回標題畫面|回到標題畫面|返回標題 / タイトルに戻る|タイトルへ戻る|タイトル画面に戻る|タイトルへ / 타이틀로 돌아가기|타이틀로|타이틀 화면으로 / Zum Titelbildschirm / Retour à l'écran titre / Volver a la pantalla de título / Voltar à tela de título / К начальному экрану / Torna alla schermata del titolo / Wróć do ekranu tytułowego
Credits / 制作人员|制作名单|制作人员名单 / 製作人員|製作名單 / スタッフ|クレジット|スタッフロール|スタッフクレジット|スタッフリスト / 제작진|크레딧|만든 사람들 / Mitwirkende / Crédits / Créditos / Créditos / Авторы|Титры|Создатели / Riconoscimenti|Crediti / Twórcy|Autorzy
Menu / 菜单 / 選單 / メニュー / 메뉴 / Menü / Menu / Menú / Menu / Меню / Menu / Menu
Paused|Pause / 暂停|已暂停 / 暫停 / ポーズ|一時停止|ポーズ中 / 일시 정지 / Pause / Pause / Pausa / Pausado|Pausa / Пауза / Pausa / Pauza
Yes / 是|是的 / 是 / はい / 예|네 / Ja / Oui / Sí / Sim / Да / Sì / Tak
No / 否 / 否 / いいえ / 아니요|아니오 / Nein / Non / No / Não / Нет / No / Nie
Confirm / 确定|确认 / 確定|確認 / 決定 / 확인|결정 / Bestätigen / Confirmer|Valider / Confirmar|Aceptar / Confirmar / Подтвердить / Conferma / Potwierdź|Zatwierdź
Cancel / 取消 / 取消 / キャンセル|取り消し / 취소 / Abbrechen / Annuler / Cancelar / Cancelar / Отмена|Отменить / Annulla / Anuluj
Back|Return / 返回 / 返回 / 戻る|もどる / 뒤로|돌아가기|뒤로 가기 / Zurück / Retour / Volver|Atrás / Voltar / Назад / Indietro / Wstecz|Wróć|Powrót
Next / 下一步 / 下一步 / 次へ|つぎへ / 다음 / Weiter / Suivant / Siguiente / Próximo|Avançar / Далее / Avanti / Dalej
Close / 关闭 / 關閉 / 閉じる|とじる / 닫기 / Schließen / Fermer / Cerrar / Fechar / Закрыть / Chiudi / Zamknij
Apply / 应用 / 套用 / 適用|適用する / 적용 / Anwenden|Übernehmen / Appliquer / Aplicar / Aplicar / Применить / Applica / Zastosuj
Delete / 删除 / 刪除 / 削除|削除する / 삭제 / Löschen / Supprimer|Effacer / Eliminar|Borrar / Excluir|Apagar / Удалить / Elimina / Usuń
Default|Defaults / 默认 / 預設 / デフォルト|初期設定 / 기본값 / Standard / Par défaut / Predeterminado|Por defecto / Padrão / По умолчанию / Predefinito / Domyślne
Retry|Try Again / 重试|再试一次 / 重試|再試一次 / リトライ|やり直す|もう一度|再挑戦 / 다시 시도|재시도|재도전 / Erneut versuchen|Nochmal versuchen / Réessayer / Reintentar / Tentar novamente / Повторить|Попробовать снова / Riprova / Spróbuj ponownie
Restart / 重新开始 / 重新開始 / リスタート|最初からやり直す / 다시 시작|재시작|다시 시작하기 / Neu starten|Neustart / Recommencer / Reiniciar / Reiniciar|Recomeçar / Начать заново / Ricomincia|Riavvia / Zacznij od nowa
Skip / 跳过|快进 / 跳過|略過 / スキップ|とばす / 건너뛰기|스킵 / Überspringen|Vorspulen / Passer|Avance rapide / Omitir / Pular / Пропустить / Salta / Pomiń
Auto / 自动 / 自動 / オート / 자동|오토|자동진행 / Auto / Auto / Auto / Auto / Авто / Auto / Auto
Log|Backlog|History|Message Log / 历史记录|对话记录|历史 / 歷史記錄|對話記錄|歷史 / ログ|バックログ|履歴|ヒストリー / 대화 기록|로그|대사록 / Verlauf|Dialogverlauf / Historique / Historial / Histórico / Журнал / Cronologia / Dziennik
Loading|Now Loading / 加载中|载入中|读取中 / 載入中|讀取中 / ロード中|読み込み中 / 불러오는 중|로딩 중 / Wird geladen|Lädt / Chargement / Cargando / Carregando / Загрузка / Caricamento / Wczytywanie|Ładowanie
Press any key / 按任意键 / 按任意鍵 / 何かキーを押してください|任意のキーを押してください|キーを押してください / 아무 키나 누르세요|아무 키나 눌러 주세요 / Beliebige Taste drücken|Drücke eine beliebige Taste / Appuyez sur une touche|Appuyez sur n'importe quelle touche / Pulsa cualquier tecla|Presiona cualquier tecla / Pressione qualquer tecla / Нажмите любую клавишу / Premi un tasto qualsiasi / Naciśnij dowolny klawisz
Press any button / 按任意按钮 / 按任意按鈕 / 何かボタンを押してください|ボタンを押してください / 아무 버튼이나 누르세요 / Beliebigen Knopf drücken / Appuyez sur un bouton / Pulsa cualquier botón / Pressione qualquer botão / Нажмите любую кнопку / Premi un pulsante qualsiasi / Naciśnij dowolny przycisk
Game Over / 游戏结束 / 遊戲結束 / ゲームオーバー / 게임 오버 / Game Over / Game Over|Partie terminée / Fin de la partida|Fin del juego / Fim de jogo / Игра окончена / Game Over / Koniec gry
Victory / 胜利 / 勝利 / 勝利 / 승리 / Sieg / Victoire / Victoria / Vitória / Победа / Vittoria / Zwycięstwo
Chapter Select|Select Chapter|Select a Chapter|Choose a Chapter|Choose Chapter / 选择章节|章节选择 / 選擇章節|章節選擇 / チャプター選択|チャプターセレクト|章を選ぶ|章選択 / 챕터 선택 / Kapitelauswahl|Kapitel wählen / Choisir un chapitre|Sélection du chapitre|Sélection de chapitre / Elegir capítulo|Selección de capítulo / Selecionar capítulo|Seleção de capítulo / Выбор главы|Выбрать главу / Selezione capitolo|Seleziona capitolo / Wybór rozdziału|Wybierz rozdział
Single Player|Singleplayer / 单人游戏 / 單人遊戲 / シングルプレイ|ひとりで遊ぶ / 싱글 플레이|싱글플레이어 / Einzelspieler / Solo|Un joueur / Un jugador / Um jogador / Одиночная игра / Giocatore singolo / Gra jednoosobowa|Tryb jednoosobowy
Multiplayer / 多人游戏 / 多人遊戲 / マルチプレイ|マルチプレイヤー / 멀티플레이|멀티플레이어 / Mehrspieler / Multijoueur / Multijugador / Multijogador / Сетевая игра|Мультиплеер / Multigiocatore / Gra wieloosobowa|Tryb wieloosobowy
Tutorial / 教程 / 教學 / チュートリアル / 튜토리얼 / Tutorial / Tutoriel|Didacticiel / Tutorial / Tutorial / Обучение / Tutorial / Samouczek
Help / 帮助 / 說明|幫助 / ヘルプ|あそびかた|遊び方 / 도움말 / Hilfe / Aide / Ayuda / Ajuda / Помощь|Справка / Aiuto / Pomoc
Achievements / 成就 / 成就 / 実績 / 업적|도전 과제 / Erfolge|Errungenschaften / Succès / Logros / Conquistas / Достижения / Obiettivi / Osiągnięcia
Gallery / 画廊|图库 / 畫廊|圖庫|藝廊 / ギャラリー / 갤러리 / Galerie / Galerie / Galería / Galeria / Галерея / Galleria / Galeria
Items|Item / 道具|物品 / 道具|物品 / アイテム|道具|どうぐ|もちもの|持ち物 / 아이템|도구|소지품 / Gegenstände / Objets / Objetos / Itens / Предметы / Oggetti / Przedmioty
Inventory / 物品栏|背包 / 物品欄|背包 / インベントリ|所持品 / 인벤토리 / Inventar / Inventaire / Inventario / Inventário / Инвентарь / Inventario / Ekwipunek|Inwentarz
Equipment|Equip / 装备 / 裝備 / 装備|そうび / 장비|장착 / Ausrüstung / Équipement / Equipamiento / Equipamento / Снаряжение|Экипировка / Equipaggiamento / Wyposażenie
Weapons|Weapon / 武器 / 武器 / 武器|ぶき / 무기 / Waffen|Waffe / Armes|Arme / Armas|Arma / Armas|Arma / Оружие / Armi|Arma / Broń
Armor|Armour / 防具|护甲|盔甲 / 防具|護甲 / 防具|ぼうぐ / 방어구 / Rüstung / Armure / Armadura / Armadura / Броня|Доспехи / Armatura / Pancerz|Zbroja
Accessories|Accessory / 饰品 / 飾品 / アクセサリー|アクセサリ|装飾品 / 장신구|액세서리 / Accessoires / Accessoires|Accessoire / Accesorios|Accesorio / Acessórios|Acessório / Аксессуары / Accessori|Accessorio / Akcesoria
Magic / 魔法 / 魔法 / 魔法|まほう / 마법 / Magie / Magie / Magia / Magia / Магия / Magia / Magia
Skills|Skill / 技能|特技 / 技能|特技 / スキル|特技|とくぎ / 스킬|기술 / Fähigkeiten|Fertigkeiten / Compétences / Habilidades|Habilidad / Habilidades / Навыки|Умения / Abilità / Umiejętności
Status / 状态 / 狀態 / ステータス / 상태|스테이터스 / Status / Statut / Estado / Status|Estado / Статус / Stato / Status
Map / 地图 / 地圖 / 地図|マップ|ちず / 지도|맵 / Karte / Carte / Mapa / Mapa / Карта / Mappa / Mapa
Quests|Quest|Missions|Mission / 任务 / 任務 / クエスト|任務 / 퀘스트|임무 / Quests|Aufgaben|Missionen / Quêtes|Missions|Mission / Misiones|Misión / Missões|Missão / Задания|Задание|Квесты / Missioni|Missione / Zadania|Misje
Journal / 日志 / 日誌 / 日誌|ジャーナル / 일지 / Tagebuch / Journal / Diario / Diário / Дневник / Diario / Dziennik
Party / 队伍 / 隊伍 / パーティ|パーティー|仲間|なかま / 파티|동료 / Gruppe / Équipe|Groupe / Grupo / Grupo / Отряд / Gruppo / Drużyna
Crafting|Craft / 制作|制造 / 製作|製造 / クラフト|製作 / 제작 / Herstellung / Fabrication / Fabricación / Fabricação / Создание|Крафт / Creazione / Wytwarzanie
Shop|Store / 商店 / 商店 / ショップ|お店 / 상점|가게 / Shop|Geschäft / Boutique|Magasin / Tienda / Loja / Магазин / Negozio / Sklep
Buy / 购买|买 / 購買|買 / 買う|かう|購入|購入する / 구매|구입 / Kaufen / Acheter / Comprar / Comprar / Купить / Compra|Acquista / Kup
Sell / 出售|卖 / 出售|賣 / 売る|うる|売却|売却する / 판매 / Verkaufen / Vendre / Vender / Vender / Продать / Vendi / Sprzedaj
Use / 使用 / 使用 / 使う|つかう|使用する|使用 / 사용|사용하기 / Benutzen|Verwenden / Utiliser / Usar / Usar / Использовать / Usa / Użyj
Discard / 丢弃 / 丟棄 / 捨てる|すてる / 버리기 / Wegwerfen / Jeter / Desechar|Tirar / Descartar / Выбросить / Getta / Wyrzuć
Attack / 攻击 / 攻擊 / 攻撃|こうげき|攻撃する / 공격 / Angriff|Angreifen / Attaquer|Attaque / Atacar|Ataque / Atacar|Ataque / Атака|Атаковать / Attacca|Attacco / Atak|Atakuj
Fight / 战斗 / 戰鬥 / たたかう|戦う / 싸우기|싸운다 / Kämpfen / Combattre / Luchar|Combatir / Lutar / Сражаться|Бой / Combatti / Walcz|Walka
Defend|Guard / 防御 / 防禦 / 防御|ぼうぎょ|ガード|防御する / 방어 / Verteidigen / Défendre / Defender / Defender / Защита|Защищаться / Difendi / Obrona
Run Away|Flee / 逃跑|逃走 / 逃跑 / にげる|逃げる|逃走 / 도망치기|도망|도망가기|도망간다 / Fliehen|Flucht / Fuir / Huir / Fugir / Бежать|Сбежать / Fuggi|Fuga / Uciekaj|Ucieczka
Talk / 交谈|对话 / 交談|對話 / 話す|はなす / 대화|대화하기|말하기 / Reden|Sprechen / Parler / Hablar / Falar|Conversar / Говорить|Поговорить / Parla / Rozmawiaj
Examine|Inspect / 调查|查看 / 調查|查看 / 調べる|しらべる / 조사하기|조사 / Untersuchen / Examiner / Examinar / Examinar / Осмотреть / Esamina / Zbadaj
Open / 打开 / 打開 / 開ける|あける|開く / 열기 / Öffnen / Ouvrir / Abrir / Abrir / Открыть / Apri / Otwórz
Pick Up / 拾取|捡起 / 拾取|撿起 / 拾う|ひろう / 줍기 / Aufheben / Ramasser / Recoger / Pegar / Подобрать / Raccogli / Podnieś
Jump / 跳跃 / 跳躍 / ジャンプ / 점프 / Springen / Sauter / Saltar / Pular|Saltar / Прыжок / Salta / Skok
Difficulty / 难度 / 難度 / 難易度 / 난이도 / Schwierigkeit|Schwierigkeitsgrad / Difficulté / Dificultad / Dificuldade / Сложность|Уровень сложности / Difficoltà / Poziom trudności
Easy / 简单 / 簡單 / かんたん|簡単|イージー|やさしい / 쉬움 / Leicht|Einfach / Facile / Fácil / Fácil / Легко|Легкий|Лёгкий / Facile / Łatwy
Normal / 普通|一般 / 普通 / ふつう|ノーマル|普通 / 보통|노멀 / Normal / Normal / Normal / Normal / Нормально|Нормальный / Normale / Normalny
Hard / 困难 / 困難 / むずかしい|難しい|ハード / 어려움|하드 / Schwer|Schwierig / Difficile / Difícil / Difícil / Сложно|Сложный|Трудный / Difficile / Trudny
Language / 语言 / 語言 / 言語|言語設定 / 언어 / Sprache / Langue / Idioma / Idioma / Язык / Lingua / Język
Sound|Audio / 声音|音频 / 聲音|音訊 / サウンド|オーディオ / 사운드|소리|오디오 / Ton|Audio / Son|Audio / Sonido|Audio / Som|Áudio / Звук|Аудио / Audio|Suono / Dźwięk
Music|BGM / 音乐|背景音乐 / 音樂|背景音樂 / BGM|音楽 / 음악|배경음|배경음악 / Musik / Musique / Música / Música / Музыка / Musica / Muzyka
Sound Effects|SFX / 音效 / 音效 / 効果音 / 효과음 / Soundeffekte / Effets sonores / Efectos de sonido / Efeitos sonoros / Звуковые эффекты / Effetti sonori / Efekty dźwiękowe
Voices|Voice / 语音 / 語音 / ボイス|音声 / 음성|보이스 / Stimmen|Sprachausgabe / Voix / Voces|Voz / Vozes|Voz / Голоса|Озвучка / Voci|Voce / Głosy
Volume / 音量 / 音量 / 音量|ボリューム / 음량|볼륨 / Lautstärke / Volume / Volumen / Volume / Громкость / Volume / Głośność
Graphics / 图像|画质 / 圖像|畫質 / グラフィック|グラフィックス / 그래픽 / Grafik / Graphismes / Gráficos / Gráficos / Графика / Grafica / Grafika
Fullscreen|Full Screen / 全屏 / 全螢幕 / フルスクリーン|全画面 / 전체 화면 / Vollbild / Plein écran / Pantalla completa / Tela cheia / Полный экран / Schermo intero / Pełny ekran
Brightness / 亮度 / 亮度 / 明るさ / 밝기 / Helligkeit / Luminosité / Brillo / Brilho / Яркость / Luminosità / Jasność
Controls / 操作|控制 / 操作|控制 / 操作方法|操作|操作説明|操作設定 / 조작|조작 방법|조작법 / Steuerung / Commandes|Contrôles / Controles / Controles / Управление / Comandi|Controlli / Sterowanie
Subtitles / 字幕 / 字幕 / 字幕 / 자막 / Untertitel / Sous-titres / Subtítulos / Legendas / Субтитры / Sottotitoli / Napisy
On / 开|开启 / 開|開啟 / オン / 켜기|켬|켜짐 / Ein|An / Activé / Activado / Ligado|Ativado / Вкл. / Attivato|Attivo / Włączone|Wł.
Off / 关 / 關 / オフ / 끄기|끔|꺼짐 / Aus / Désactivé / Desactivado / Desligado|Desativado / Выкл. / Disattivato|Disattivo / Wyłączone|Wył.
Q.Save / 快存 / 快存|Q.儲存 / Q.セーブ / Q.저장|Q.저장하기 / S.Speichern / Sauv. rapide / Guardar R. / Salvar R. / Б.Сохр / Salv. rapido / S.Zapis
Q.Load / 快读 / 快讀|Q.讀取 / Q.ロード / Q.불러오기 / S.Laden / Charg. rapide|Chargement R. / Cargar R. / Carregar R. / Б.Загр / Caric. rapido|Carica R. / S.Wczytaj
Automatic Saves|Autosaves|Autosave|Auto Save / 自动存档 / 自動存檔|自動儲存 / オートセーブ / 자동 저장|자동 세이브 / Automatische Speicherstände|Automatisches Speichern / Sauvegardes automatiques|Sauvegarde automatique / Guardado automático / Salvamento automático / Автосохранения|Автосохранение / Salvataggi automatici|Salvataggio automatico / Automatyczny zapis|Autozapis
Empty Slot / 空存档位 / 空槽|空的欄位 / 空のスロット / 빈 슬롯 / Leerer Speicherplatz / Emplacement vide / Ranura vacía / Espaço vazio / Пустой слот / Spazio vuoto / Puste miejsce
About / 关于 / 關於 / バージョン情報 / 버전 정보 / Über / À propos / Acerca de / Sobre / Об игре / Informazioni / Informacje
Display / 显示 / 顯示 / ディスプレイ / 화면 모드 / Anzeige / Affichage / Pantalla / Tela / Режим экрана / Schermo / Wyświetlanie
Window|Windowed / 窗口|窗口化|窗口模式 / 視窗|視窗化|視窗模式 / ウィンドウ|ウィンドウモード / 창 화면|창 모드 / Fenster|Fenstermodus / Fenêtre|Fenêtré / Ventana|Modo ventana / Janela|Modo janela / Оконный|В окне / Finestra|In finestra / Okno|W oknie
Unseen Text|Unread Text / 未读文本 / 未讀文字 / 未読テキスト|未読スキップ / 읽지 않은 지문 / Ungesehener Text / Texte non lu / Texto no visto / Texto não visto / Непрочитанный текст|Непрочитанного / Testo non letto / Tekst niewidziany|Tekst niewidoczny
After Choices / 选项后继续 / 選擇後 / 選択肢後 / 선택지 이후 / Nach Entscheidungen / Après les choix / Después de decisiones / Após as escolhas / После выборов / Dopo le scelte / Tekst po wyborze
Transitions / 转场|忽略转场 / 轉場|過渡 / トランジション|画面効果 / 화면 전환 효과 / Übergänge / Transitions / Transiciones / Transições / Переходы|Переходов / Transizioni / Przejścia
Text Speed|Message Speed / 文字速度 / 文字顯示速度|文字速度 / 文字表示速度|メッセージ速度|テキスト速度|文字速度 / 텍스트 속도 / Textgeschwindigkeit / Vitesse du texte / Velocidad de texto|Velocidad del texto / Velocidade do texto / Скорость текста / Velocità del testo / Szybkość tekstu
Auto-Forward Time|Auto Speed / 自动前进时间|自动播放速度 / 自動前進時間|自動播放速度 / オート待ち時間|オート速度|オートモード速度 / 자동 진행 시간 / Automatischer Vorlauf / Avance automatique / Tiempo de avance automático / Tempo de avanço automático / Скорость авточтения / Ritmo di avanzamento automatico / Czas automatycznego przewijania
Master Volume / 主音量 / 主音量 / 全体音量|マスター音量|マスターボリューム / 전체 음량|마스터 볼륨 / Gesamtlautstärke / Volume principal|Volume général / Volumen general|Volumen principal / Volume geral / Общая громкость / Volume generale / Głośność ogólna|Głośność główna
Music Volume|BGM Volume / 音乐音量 / 音樂音量 / 音楽の音量|BGM音量 / 배경음 음량|배경음악 음량 / Musiklautstärke / Volume de la musique / Volumen de música|Volumen música / Volume da música / Громкость музыки / Volume della musica / Głośność muzyki
Sound Volume|SE Volume|SFX Volume|Sound Effects Volume / 音效音量 / 音效音量 / 効果音の音量|SE音量|効果音音量 / 효과음 음량 / Geräuschlautstärke|Effektlautstärke / Volume des sons|Volume des effets / Volumen de sonido|Volumen sonido|Volumen de efectos / Volume dos sons|Volume dos efeitos / Громкость звуков|Громкость эффектов / Volume dei suoni|Volume degli effetti / Głośność dźwięku|Głośność efektów
Voice Volume / 语音音量 / 語音音量 / ボイスの音量|ボイス音量 / 음성 음량 / Sprachlautstärke / Volume des voix / Volumen de voz|Volumen voz / Volume das vozes / Громкость голоса|Громкость голосов / Volume della voce|Volume delle voci / Głośność głosu
Mute All / 全部静音 / 全部靜音 / 全てミュート|すべてミュート / 모두 음소거|모든 소리 끄기 / Alles stumm|Alles stummschalten / Tout couper|Couper tous les sons / Silenciar todo / Silenciar tudo / Без звука|Отключить все звуки / Silenzia tutto|Disattiva audio / Wycisz wszystko
Keyboard / 键盘 / 鍵盤 / キーボード / 키보드 / Tastatur / Clavier / Teclado / Teclado / Клавиатура / Tastiera / Klawiatura
Mouse / 鼠标 / 滑鼠 / マウス / 마우스 / Maus / Souris / Ratón / Mouse / Мышь / Mouse / Mysz|Myszka
Gamepad|Controller / 手柄 / 遊戲手把|手把|控制器 / ゲームパッド|コントローラー / 게임패드|컨트롤러 / Gamepad / Manette / Mando|Control / Controle / Геймпад|Контроллер / Gamepad / Gamepad|Kontroler
`;

// Speakers without a name of their own. The model takes a lone "Me" for "to me".
const SPEAKERS = `
Me|I|Myself / 我 / 我 / 私|僕|俺|自分|わたし|あたし|ぼく|おれ|ボク|オレ|ワタシ / 나|저 / Ich / Moi|Je / Yo / Eu / Я / Io / Ja
You / 你|您 / 你|您 / あなた|君|きみ|キミ|お前 / 너|당신 / Du|Sie / Toi|Vous / Tú / Você / Ты|Вы / Tu / Ty
Everyone|Everybody|All / 大家|众人|全员|所有人 / 大家|眾人|全員|所有人 / 全員|みんな|皆|一同 / 모두|전원 / Alle / Tous|Tout le monde / Todos / Todos|Todo mundo / Все / Tutti / Wszyscy
`;

const OTHER_SCRIPT = new Set(['', 'auto', 'zh', 'zh-TW', 'ja', 'ko', 'ru', 'uk', 'ar', 'th']); // or not known

const keyOf = (s) => s.normalize('NFKC').toLowerCase().replace(/[\s'’‘"“”・·.]+/gu, '');
function lookUp(table) {
  const ROWS = table.trim().split('\n').map((row) => row.split(' / ').map((spellings) => spellings.split('|')));
  const FOUND = new Map(); // spelling → { row, languages }, or null if it has two meanings
  ROWS.forEach((row, n) => row.forEach((spellings, i) => spellings.forEach((s) => {
    const key = keyOf(s), known = FOUND.get(key);
    if (known === undefined) FOUND.set(key, { row: n, languages: [ORDER[i]] });
    else if (known?.row === n) known.languages.push(ORDER[i]);
    else FOUND.set(key, null);
  })));
  return { ORDER, ROWS, FOUND };
}
const { ROWS, FOUND } = lookUp(TABLE), WHO = lookUp(SPEAKERS);

// The list of languages is often the first thing a game shows. JavaScript knows their names, in their own spelling and in that of all others.
const TONGUES = 'en fr de es es-419 it pt pt-BR pl ru uk cs sk hu ro bg hr sr el tr nl sv da nb no fi ar he fa hi th vi id ms ja ko zh zh-Hans zh-Hant'.split(' ');
const ALSO = { 'Español (Latinoamérica)': 'es-419', 'Español - Latinoamérica': 'es-419', 'Español (España)': 'es', 'Español - España': 'es', 'Português do Brasil': 'pt-BR', 'Português - Brasil': 'pt-BR', 'Português Brasileiro': 'pt-BR', 'Português (Portugal)': 'pt', 'Português - Portugal': 'pt', 'Bahasa Indonesia': 'id', 'Bahasa Melayu': 'ms', Česky: 'cs' };
const tongue = (code, into) => new Intl.DisplayNames([{ zh: 'zh-Hans', 'zh-TW': 'zh-Hant' }[into] ?? into], { type: 'language' }).of(code);
let OWN = null; // spelling → code, worked out when it is needed for the first time

function languageName(word, target) {
  OWN ??= new Map([...TONGUES.map((code) => [tongue(code, code === 'zh' ? 'zh-Hans' : code), code]), ...Object.entries(ALSO)].map(([name, code]) => [keyOf(name), code]));
  const code = OWN.get(keyOf(word)), name = code && tongue(code, target);
  return name ? name[0].toLocaleUpperCase(target) + name.slice(1) : '';
}

/**
 * The usual word for a menu entry in the target language, or '' if the model has to translate it.
 * source is the language of the game, if it is known.
 */
export function menuWord(text, target, source = '') {
  const language = languageName(text, target);
  if (language) return text === text.toUpperCase() && text !== text.toLowerCase() ? language.toLocaleUpperCase(target) : language;
  const column = ORDER.indexOf(target);
  if (column < 0) return '';
  const [, word, tail] = text.trim().match(/^(.*?)([\s.…:：!！?？]*)$/su);
  const found = FOUND.get(keyOf(word));
  if (!found) return '';
  if (/^\p{Script=Latin}/u.test(word)) {
    // "Son" is sound in French and a child in English. Unless the game is known to be French, short words count as English.
    const from = OTHER_SCRIPT.has(source) ? ([...word].length < 5 ? 'en' : '') : source;
    if (from && !found.languages.includes(from)) return '';
  }
  const out = ROWS[found.row][column][0];
  const capitals = word.length > 1 && word === word.toUpperCase() && word !== word.toLowerCase();
  return (capitals ? out.toLocaleUpperCase(target) : out) + (tail && !out.endsWith('.') ? tail.trimEnd() : '');
}

const BAR = ['Back', 'Log', 'Skip', 'Auto', 'Save', 'Load', 'Quick Save', 'Quick Load', 'Q.Save', 'Q.Load', 'Settings', 'Options', 'Menu'];
let buttons = null; // the same in all languages, the longest first
/** How many of these buttons are in the text, and which share of it is something else? */
function buttonsIn(text) {
  buttons ??= [...new Set(ROWS.filter((row) => BAR.includes(row[0][0])).flat(2).map(keyOf))].sort((a, b) => b.length - a.length);
  const all = keyOf(text).replace(/\P{L}/gu, '');
  let rest = all, n = 0;
  for (const word of buttons) if (rest.includes(word)) { rest = rest.replace(word, ' '); n++; }
  return { n, other: rest.replaceAll(' ', '').length / (all.length || 1) };
}
/** Is this the row of little buttons below the text of a visual novel, "Back History Skip Auto Save …"? At least four of them, and not much besides. */
export function isButtonBar(text) { const { n, other } = buttonsIn(text); return n > 3 && other < (n > 4 ? 0.35 : 0.15); }
/** Is this one of them, or two that were found in one piece? */
export function isButtons(text) { const { n, other } = buttonsIn(text); return n > 0 && other < 0.2; }

const plain = (text) => keyOf(text.trim().replace(/[\s.…:：!！?？]+$/u, ''));
/** Is this such a word, in whatever language? */
export const isMenuWord = (text) => FOUND.has(plain(text));
// Not in the table, because "True." is also what people say in a conversation, and then it is translated in another way.
const TRUE_OR_FALSE = new Set('true false wahr richtig falsch vrai faux verdadero verdadeiro falso vero верно неверно правда ложь prawda fałsz 正确 错误 对 错 正確 錯誤 對 錯 正しい 間違い 참 거짓'.split(' ').map(keyOf));
/** "Yes" and "No", "True" and "False" are answers, wherever they stand, and never buttons. */
export const isYesOrNo = (text) => ['Yes', 'No'].includes(ROWS[FOUND.get(plain(text))?.row]?.[0][0]) || TRUE_OR_FALSE.has(plain(text));

/** The same for a speaker who is only called "me", "you" or "everyone". "Io" and "Ty" are names, unless the game is Italian or Polish. */
export function speakerWord(name, target, source = '') {
  const column = ORDER.indexOf(target), found = WHO.FOUND.get(keyOf(name));
  if (column < 0 || !found || (/^\p{Script=Latin}/u.test(name) && !found.languages.includes(OTHER_SCRIPT.has(source) ? 'en' : source))) return '';
  return WHO.ROWS[found.row][column][0];
}

/** "Me" and "You" in front of a line are both the player's own character. */
export function isPlayer(name, source = '') { return Boolean(speakerWord(name, 'en', source)) && WHO.FOUND.get(keyOf(name)).row < 2; }

export const menuTable = { ORDER, ROWS, FOUND }, speakerTable = WHO;
