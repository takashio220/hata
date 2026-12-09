(() => {
    "use strict";

    // =========================================================================
    // 定数・マスタデータ
    // =========================================================================

    const HATA_BASE = Object.freeze([
        { id: 0, displayName: "赤", color: "red", fontColor: "white" },
        { id: 1, displayName: "黄", color: "yellow", fontColor: "black" },
        { id: 2, displayName: "青", color: "blue", fontColor: "white" },
        { id: 3, displayName: "黒", color: "black", fontColor: "white" },
        { id: 4, displayName: "緑", color: "green", fontColor: "white" },
        { id: 5, displayName: "ｵﾚﾝｼﾞ", color: "orange", fontColor: "black" },
        { id: 6, displayName: "紫", color: "purple", fontColor: "white" },
        { id: 7, displayName: "ﾋﾟﾝｸ", color: "pink", fontColor: "black" },
        { id: 8, displayName: "茶", color: "brown", fontColor: "white" },
        { id: 9, displayName: "ﾗﾁｽﾐ", color: "whitesmoke", fontColor: "black" },
        { id: 10, displayName: "ﾗﾁｽﾐ", color: "yellowgreen", fontColor: "black" },
        { id: 11, displayName: "ﾚﾌｨｽﾗ", color: "bisque", fontColor: "black" },
        { id: 12, displayName: "ﾐｷﾞｽｼ", color: "mediumpurple", fontColor: "white" },
        { id: 13, displayName: "ﾍﾞﾚﾌｧ", color: "gray", fontColor: "white" },
        { id: 14, displayName: "ｴｽｿﾍﾞ", color: "powderblue", fontColor: "black" },
    ]);

    const DEFAULT_ENABLED_HATA_ORDER = Object.freeze([0, 1, 2, 3, 4]);
    const JAN_NUMS = Object.freeze([10, 11, 12, 13, 15, 16, 17, 18, 20, 21, 22, 23, 25]);
    const MAX_JAN_NUM = Math.max(...JAN_NUMS);
    const DEFAULT_JAN_NUM = 16;

    const LESSON_IDS = Object.freeze([
        "①", "②", "③", "④", "⑤", "⑥", "⑦",
        "⑧", "⑨", "⑩", "⑪", "⑫", "⑬", "⑭",
    ]);
    const PRINT_LESSON_NUM = 14; // A4横1ページに収まるレッスン数
    const DATE_TIME_HTML = "　  /　　(　　)<br />AM/PM　　 ： 　";

    const LESSON_MODES = Object.freeze([
        { name: "練習1(後半に1回)", startRule: "secondHalf", count: 1 },
        { name: "練習2(後半で2回)", startRule: "secondHalf", count: 2 },
        { name: "練習3(先頭以外で2回)", startRule: "afterFirst", count: 2 },
        { name: "練習4(先頭以外で3回)", startRule: "afterFirst", count: 3 },
        { name: "練習5(先頭以外で均等)", startRule: "afterFirst", count: 0 },
        { name: "練習6(ランダム)", startRule: "anywhere", count: 0 },
    ]);

    const STORAGE_KEY = "hata_settings_v2";

    // =========================================================================
    // 乱数・レッスン生成（純粋関数）
    // =========================================================================

    /**
     * バイアスのない一様乱数 [0, max) を返す
     */
    function randomInt(max) {
        if (max <= 1) return 0;
        const limit = Math.floor(0x100000000 / max) * max;
        const buf = new Uint32Array(1);
        let value;
        do {
            crypto.getRandomValues(buf);
            value = buf[0];
        } while (value >= limit);
        return value % max;
    }

    /**
     * Fisher-Yates アルゴリズムによる非破壊シャッフル
     */
    function shuffle(source) {
        const arr = [...source];
        for (let i = arr.length - 1; i > 0; i--) {
            const j = randomInt(i + 1);
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }

    /**
     * 0..n-1 から重複なく k 個を選ぶ
     */
    function pickWithoutReplacement(n, k) {
        const pool = Array.from({ length: n }, (_, idx) => idx);
        return shuffle(pool).slice(0, k);
    }

    /**
     * 0..n-1 の整数を均等に合計 k 個含むシャッフル済み配列を作る。
     * firstIndex が指定された場合、先頭要素を firstIndex に固定する。
     */
    function createBalancedIndexArray(n, k, firstIndex = null) {
        if (k <= 0) return [];
        if (n <= 1) return Array(k).fill(0);

        const q = Math.trunc(k / n);
        const r = k % n;
        const result = [];

        for (let repeat = 0; repeat < q; repeat++) {
            for (let v = 0; v < n; v++) {
                result.push(v);
            }
        }

        if (r > 0) {
            if (firstIndex !== null && q === 0) {
                // k < n のときは firstIndex を確実に含め、残りを重複なく選ぶ
                const others = Array.from({ length: n }, (_, idx) => idx)
                    .filter((idx) => idx !== firstIndex);
                result.push(firstIndex, ...shuffle(others).slice(0, r - 1));
            } else {
                result.push(...pickWithoutReplacement(n, r));
            }
        }

        if (firstIndex === null) {
            return shuffle(result);
        }

        const pos = result.indexOf(firstIndex);
        if (pos !== -1) {
            result.splice(pos, 1);
        }
        return [firstIndex, ...shuffle(result)];
    }

    /**
     * 1レッスン分のハタ配列を生成する
     */
    function generateSingleLesson(enabledOrder, janNum, mode, firstSlot) {
        const colorCount = enabledOrder.length;
        const toHata = (slot) => HATA_BASE[enabledOrder[slot]];

        // 1色のみの場合はその色で埋める（旧コードの赤固定バグを修正）
        if (colorCount === 1) {
            return Array(janNum).fill(toHata(0));
        }

        // 完全ランダムモード
        if (mode.startRule === "anywhere" && mode.count === 0) {
            return createBalancedIndexArray(colorCount, janNum, firstSlot).map(toHata);
        }

        const newSlot = colorCount - 1;
        const newSoundStartIndex =
            mode.startRule === "secondHalf" ? Math.ceil(janNum / 2) : 1;
        const prefixLen = Math.min(Math.max(newSoundStartIndex - 1, 0), janNum - 1);

        let restOld;
        let newCount;

        if (mode.count > 0) {
            const maxNewSlots = Math.max(0, janNum - 1 - prefixLen);
            newCount = Math.min(mode.count, maxNewSlots);
            const oldSlots = createBalancedIndexArray(newSlot, janNum - newCount, firstSlot);
            restOld = oldSlots.slice(1);
        } else {
            // 先頭以外で均等（練習5）
            const allSlots = createBalancedIndexArray(colorCount, janNum, firstSlot);
            const rest = allSlots.slice(1);
            newCount = rest.filter((slot) => slot === newSlot).length;
            restOld = shuffle(rest.filter((slot) => slot !== newSlot));
        }

        const prefix = restOld.slice(0, prefixLen);
        const suffix = shuffle([
            ...restOld.slice(prefixLen),
            ...Array(newCount).fill(newSlot),
        ]);

        return [firstSlot, ...prefix, ...suffix].map(toHata);
    }

    /**
     * 全レッスン分（14セット）を生成する。先頭の色が均等になるように配分。
     */
    function generateLessons(enabledOrder, janNum, mode) {
        const allowNewAtStart = mode.startRule === "anywhere" || enabledOrder.length === 1;
        const firstColorPoolSize = allowNewAtStart
            ? enabledOrder.length
            : enabledOrder.length - 1;

        const firstSlots = createBalancedIndexArray(firstColorPoolSize, LESSON_IDS.length);
        return firstSlots.map((firstSlot, index) => ({
            uid: `lesson-${index}`,
            label: LESSON_IDS[index],
            flags: generateSingleLesson(enabledOrder, janNum, mode, firstSlot),
        }));
    }

    // =========================================================================
    // 設定の永続化（localStorage）
    // =========================================================================

    function sanitizeHataOrder(order) {
        if (!Array.isArray(order)) return [...DEFAULT_ENABLED_HATA_ORDER];
        const seen = new Set();
        const valid = [];
        for (const raw of order) {
            const id = Number.parseInt(raw, 10);
            if (Number.isInteger(id) && id >= 0 && id < HATA_BASE.length && !seen.has(id)) {
                seen.add(id);
                valid.push(id);
            }
        }
        return valid.length > 0 ? valid : [...DEFAULT_ENABLED_HATA_ORDER];
    }

    function loadSettings() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) {
                return {
                    enabledHataOrder: [...DEFAULT_ENABLED_HATA_ORDER],
                    janNum: DEFAULT_JAN_NUM,
                };
            }
            const parsed = JSON.parse(raw);
            const janNum = JAN_NUMS.includes(parsed.janNum) ? parsed.janNum : DEFAULT_JAN_NUM;
            return {
                enabledHataOrder: sanitizeHataOrder(parsed.enabledHataOrder),
                janNum,
            };
        } catch {
            return {
                enabledHataOrder: [...DEFAULT_ENABLED_HATA_ORDER],
                janNum: DEFAULT_JAN_NUM,
            };
        }
    }

    function saveSettings(enabledHataOrder, janNum) {
        try {
            localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify({ enabledHataOrder, janNum })
            );
        } catch {
            // プライベートブラウズ等で保存できない場合は無視
        }
    }

    // =========================================================================
    // アプリケーション状態
    // =========================================================================

    const initialSettings = loadSettings();

    const state = {
        enabledHataOrder: initialSettings.enabledHataOrder,
        draftEnabledHataOrder: null,
        janNum: initialSettings.janNum,
        selectedModeIndex: null,
        generatedJanNum: initialSettings.janNum,
        lessons: [],
        highlightedHataId: null,
        highlightedLessonUids: new Set(),
        isSettingsOpen: false,
        isSortMode: false,
    };

    // =========================================================================
    // DOM参照
    // =========================================================================

    const dom = {
        hataColors: document.getElementById("hataColors"),
        settingsButton: document.getElementById("settingsButton"),
        settingsDrawer: document.getElementById("divHiddenHataColors"),
        activeHataEditor: document.getElementById("activeHataEditor"),
        inactiveHataEditor: document.getElementById("inactiveHataEditor"),
        saveSettingsButton: document.getElementById("saveSettingsButton"),
        cancelSettingsButton: document.getElementById("cancelSettingsButton"),
        recoverSettingsButton: document.getElementById("recoverSettingsButton"),
        janButtons: document.getElementById("janButtons"),
        rensyuButtons: document.getElementById("rensyuButtons"),
        hataLesson: document.getElementById("hataLesson"),
        printLesson: document.getElementById("printLesson"),
        refreshLesson: document.getElementById("refreshLesson"),
        resetHighlightButton: document.getElementById("resetHighlightButton"),
        toggleHandleButton: document.getElementById("toggleHandleButton"),
    };

    // =========================================================================
    // 描画関数
    // =========================================================================

    function getJanColorClass(num) {
        if (num === 10) return "fontOrange";
        if (num >= 11 && num <= 15) return "fontBlue";
        if (num >= 21 && num <= 25) return "fontGreen";
        return "";
    }

    function renderActiveHataSummary() {
        dom.hataColors.replaceChildren();
        const lastIdx = state.enabledHataOrder.length - 1;

        state.enabledHataOrder.forEach((hataId, idx) => {
            const hata = HATA_BASE[hataId];
            const chip = document.createElement("span");
            chip.className = "hata-chip";
            if (idx === lastIdx && state.enabledHataOrder.length > 1) {
                chip.classList.add("is-newest");
                chip.title = "新しいハタ";
            }
            chip.style.backgroundColor = hata.color;
            chip.style.color = hata.fontColor;
            chip.textContent = hata.displayName;

            if (idx === lastIdx && state.enabledHataOrder.length > 1) {
                const badge = document.createElement("span");
                badge.className = "newest-badge";
                badge.textContent = "新";
                chip.appendChild(badge);
            }
            dom.hataColors.appendChild(chip);
        });
    }

    function renderSettingsDrawer() {
        dom.settingsButton.classList.toggle("hidden", state.isSettingsOpen);
        dom.settingsDrawer.classList.toggle("hidden", !state.isSettingsOpen);
        if (!state.isSettingsOpen || !state.draftEnabledHataOrder) return;

        const activeIds = state.draftEnabledHataOrder;
        const inactiveIds = HATA_BASE
            .map((h) => h.id)
            .filter((id) => !activeIds.includes(id));

        dom.activeHataEditor.replaceChildren();
        dom.inactiveHataEditor.replaceChildren();

        activeIds.forEach((hataId, idx) => {
            const hata = HATA_BASE[hataId];
            const chip = document.createElement("div");
            chip.className = "hata-editor-chip";
            chip.draggable = true;
            chip.dataset.hataId = String(hataId);
            chip.dataset.zone = "active";
            chip.style.backgroundColor = hata.color;
            chip.style.color = hata.fontColor;

            const label = document.createElement("span");
            label.textContent = hata.displayName;
            chip.appendChild(label);

            if (idx === activeIds.length - 1 && activeIds.length > 1) {
                const badge = document.createElement("span");
                badge.className = "newest-badge";
                badge.textContent = "新";
                chip.appendChild(badge);
            }

            if (idx > 0) {
                const leftBtn = document.createElement("button");
                leftBtn.type = "button";
                leftBtn.className = "chip-action-btn";
                leftBtn.textContent = "←";
                leftBtn.title = "左へ移動";
                leftBtn.setAttribute("aria-label", `${hata.displayName}を左へ移動`);
                leftBtn.addEventListener("click", () => moveDraftActiveHata(idx, idx - 1));
                chip.appendChild(leftBtn);
            }

            if (idx < activeIds.length - 1) {
                const rightBtn = document.createElement("button");
                rightBtn.type = "button";
                rightBtn.className = "chip-action-btn";
                rightBtn.textContent = "→";
                rightBtn.title = "右へ移動";
                rightBtn.setAttribute("aria-label", `${hata.displayName}を右へ移動`);
                rightBtn.addEventListener("click", () => moveDraftActiveHata(idx, idx + 1));
                chip.appendChild(rightBtn);
            }

            if (activeIds.length > 1) {
                const removeBtn = document.createElement("button");
                removeBtn.type = "button";
                removeBtn.className = "chip-action-btn";
                removeBtn.textContent = "×";
                removeBtn.title = "使わないハタに移動";
                removeBtn.setAttribute("aria-label", `${hata.displayName}を外す`);
                removeBtn.addEventListener("click", () => deactivateDraftHata(hataId));
                chip.appendChild(removeBtn);
            }

            attachHataChipDragEvents(chip);
            dom.activeHataEditor.appendChild(chip);
        });

        inactiveIds.forEach((hataId) => {
            const hata = HATA_BASE[hataId];
            const chip = document.createElement("div");
            chip.className = "hata-editor-chip";
            chip.draggable = true;
            chip.dataset.hataId = String(hataId);
            chip.dataset.zone = "inactive";
            chip.style.backgroundColor = hata.color;
            chip.style.color = hata.fontColor;
            chip.title = "クリックまたはドラッグで使うハタに追加";

            const label = document.createElement("span");
            label.textContent = `+ ${hata.displayName}`;
            chip.appendChild(label);

            chip.addEventListener("click", () => activateDraftHata(hataId));
            attachHataChipDragEvents(chip);
            dom.inactiveHataEditor.appendChild(chip);
        });
    }

    function renderJanButtons() {
        dom.janButtons.replaceChildren();
        JAN_NUMS.forEach((num) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `janNumButton ${getJanColorClass(num)}`.trim();
            if (num === state.janNum) {
                btn.classList.add("active");
            }
            btn.textContent = `${num}回`;
            btn.setAttribute("aria-pressed", String(num === state.janNum));
            btn.addEventListener("click", () => {
                state.janNum = num;
                renderJanButtons();
            });
            dom.janButtons.appendChild(btn);
        });
    }

    function renderLessonModeButtons() {
        dom.rensyuButtons.replaceChildren();
        LESSON_MODES.forEach((mode, index) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "lessonMode";
            if (index === state.selectedModeIndex) {
                btn.classList.add("active");
            }
            btn.textContent = mode.name;
            btn.setAttribute("aria-pressed", String(index === state.selectedModeIndex));
            btn.addEventListener("click", () => {
                state.selectedModeIndex = index;
                state.generatedJanNum = state.janNum;
                saveSettings(state.enabledHataOrder, state.janNum);
                regenerateLessons();
            });
            dom.rensyuButtons.appendChild(btn);
        });
    }

    function renderToolbar() {
        const hasLessons = state.lessons.length > 0;
        const hasHighlight =
            state.highlightedHataId !== null || state.highlightedLessonUids.size > 0;

        dom.printLesson.classList.toggle("hidden", !hasLessons);
        dom.refreshLesson.classList.toggle("hidden", !hasLessons);
        dom.toggleHandleButton.classList.toggle("hidden", !hasLessons);
        dom.resetHighlightButton.classList.toggle("hidden", !hasLessons || !hasHighlight);
        dom.toggleHandleButton.setAttribute("aria-pressed", String(state.isSortMode));
    }

    function renderLessons() {
        dom.hataLesson.replaceChildren();

        if (state.lessons.length === 0) {
            const empty = document.createElement("p");
            empty.className = "empty-state";
            empty.textContent = "上の「回数」と「練習モード」を選ぶと、14セット分のレッスン表が作成されます。";
            dom.hataLesson.appendChild(empty);
            renderToolbar();
            return;
        }

        const list = document.createElement("ul");
        list.id = "sortableLesson";
        list.className = "lesson-list";
        if (state.isSortMode) {
            list.classList.add("sort-mode");
        }

        const highlightedId = state.highlightedHataId;

        state.lessons.forEach((lesson, rowIndex) => {
            const li = document.createElement("li");
            li.className = "lesson-item";
            if (rowIndex >= PRINT_LESSON_NUM) {
                li.classList.add("noprint");
            }
            li.dataset.rowIndex = String(rowIndex);
            li.draggable = state.isSortMode;
            if (state.isSortMode) {
                attachLessonRowDragEvents(li, rowIndex);
            }

            const table = document.createElement("table");
            table.className = "lesson";
            if (state.highlightedLessonUids.has(lesson.uid)) {
                table.classList.add("highlight");
            }

            const tbody = document.createElement("tbody");
            const numTr = document.createElement("tr");
            numTr.className = "trLessonNum";
            const hataTr = document.createElement("tr");
            hataTr.className = "trHata";
            const kakikomiTr = document.createElement("tr");
            kakikomiTr.className = "trKakikomi";

            // 左端のレッスン番号・印刷用日時欄
            const numCell = document.createElement("td");
            numCell.rowSpan = 3;
            numCell.className = "tdlessonNum";

            const numBtn = document.createElement("button");
            numBtn.type = "button";
            numBtn.className = "lessonNum";
            numBtn.textContent = lesson.label;
            numBtn.title = "クリックでこの行を強調表示";
            numBtn.addEventListener("click", () => toggleLessonHighlight(lesson.uid));
            numCell.appendChild(numBtn);

            const dateDiv = document.createElement("div");
            dateDiv.className = "divDateTime";
            dateDiv.innerHTML = DATE_TIME_HTML;
            numCell.appendChild(dateDiv);
            numTr.appendChild(numCell);

            // 各列（最大25列、janNum以降は印刷用の空欄）
            for (let col = 0; col < MAX_JAN_NUM; col++) {
                if (col < lesson.flags.length) {
                    const hata = lesson.flags[col];
                    const isMatch = highlightedId === hata.id;
                    const isDimmed = highlightedId !== null && !isMatch;

                    const janTd = document.createElement("td");
                    janTd.className = "tdJanNum";
                    janTd.textContent = String(col + 1);
                    if (isDimmed) janTd.classList.add("transparent");
                    if (isMatch) {
                        janTd.classList.add("highlight");
                        janTd.style.backgroundColor = hata.color;
                        janTd.style.color = hata.fontColor;
                    }
                    numTr.appendChild(janTd);

                    const hataTd = document.createElement("td");
                    hataTd.className = "tdHata";
                    hataTd.style.backgroundColor = hata.color;
                    hataTd.style.color = hata.fontColor;
                    if (isDimmed) hataTd.classList.add("transparent");
                    if (isMatch) hataTd.classList.add("highlight");
                    hataTd.title = `${hata.displayName}を強調表示`;
                    hataTd.addEventListener("click", () => toggleHataHighlight(hata.id));

                    const mask = document.createElement("div");
                    mask.className = "mask";
                    mask.textContent = hata.displayName;
                    hataTd.appendChild(mask);
                    hataTr.appendChild(hataTd);
                } else {
                    const spaceNumTd = document.createElement("td");
                    spaceNumTd.className = "tdJanNum tdSpace";
                    spaceNumTd.textContent = String(col + 1);
                    numTr.appendChild(spaceNumTd);

                    const spaceHataTd = document.createElement("td");
                    spaceHataTd.className = "tdHata tdSpace";
                    hataTr.appendChild(spaceHataTd);
                }

                kakikomiTr.appendChild(document.createElement("td"));
            }

            // 並べ替えハンドル列
            const handleTd = document.createElement("td");
            handleTd.rowSpan = 2;
            handleTd.className = "tdHandle";

            const handleControls = document.createElement("div");
            handleControls.className = "handle-controls";

            const grip = document.createElement("span");
            grip.className = "drag-grip";
            grip.textContent = "⠿";
            grip.title = "ドラッグして並べ替え";
            handleControls.appendChild(grip);

            const upBtn = document.createElement("button");
            upBtn.type = "button";
            upBtn.className = "move-row-btn";
            upBtn.textContent = "↑";
            upBtn.disabled = rowIndex === 0;
            upBtn.setAttribute("aria-label", `${lesson.label}を上に移動`);
            upBtn.addEventListener("click", () => moveLessonRow(rowIndex, rowIndex - 1));
            handleControls.appendChild(upBtn);

            const downBtn = document.createElement("button");
            downBtn.type = "button";
            downBtn.className = "move-row-btn";
            downBtn.textContent = "↓";
            downBtn.disabled = rowIndex === state.lessons.length - 1;
            downBtn.setAttribute("aria-label", `${lesson.label}を下に移動`);
            downBtn.addEventListener("click", () => moveLessonRow(rowIndex, rowIndex + 1));
            handleControls.appendChild(downBtn);

            handleTd.appendChild(handleControls);
            numTr.appendChild(handleTd);

            tbody.append(numTr, hataTr, kakikomiTr);
            table.appendChild(tbody);
            li.appendChild(table);
            list.appendChild(li);
        });

        dom.hataLesson.appendChild(list);
        renderToolbar();
    }

    // =========================================================================
    // 状態更新アクション
    // =========================================================================

    function regenerateLessons() {
        if (state.selectedModeIndex === null) return;
        const mode = LESSON_MODES[state.selectedModeIndex];
        state.lessons = generateLessons(state.enabledHataOrder, state.generatedJanNum, mode);
        state.highlightedHataId = null;
        state.highlightedLessonUids.clear();
        renderLessonModeButtons();
        renderLessons();
    }

    function toggleHataHighlight(hataId) {
        state.highlightedHataId = state.highlightedHataId === hataId ? null : hataId;
        renderLessons();
    }

    function toggleLessonHighlight(uid) {
        if (state.highlightedLessonUids.has(uid)) {
            state.highlightedLessonUids.delete(uid);
        } else {
            state.highlightedLessonUids.add(uid);
        }
        renderLessons();
    }

    function resetAllHighlights() {
        state.highlightedHataId = null;
        state.highlightedLessonUids.clear();
        renderLessons();
    }

    function moveLessonRow(fromIndex, toIndex) {
        if (
            fromIndex === toIndex ||
            toIndex < 0 ||
            toIndex >= state.lessons.length
        ) {
            return;
        }
        const [moved] = state.lessons.splice(fromIndex, 1);
        state.lessons.splice(toIndex, 0, moved);
        renderLessons();
    }

    function moveDraftActiveHata(fromIndex, toIndex) {
        const list = state.draftEnabledHataOrder;
        if (!list || fromIndex === toIndex || toIndex < 0 || toIndex >= list.length) {
            return;
        }
        const [moved] = list.splice(fromIndex, 1);
        list.splice(toIndex, 0, moved);
        renderSettingsDrawer();
    }

    function activateDraftHata(hataId, insertIndex = null) {
        const list = state.draftEnabledHataOrder;
        if (!list) return;
        const existingIdx = list.indexOf(hataId);
        if (existingIdx !== -1) {
            list.splice(existingIdx, 1);
        }
        if (insertIndex === null || insertIndex >= list.length) {
            list.push(hataId);
        } else {
            list.splice(insertIndex, 0, hataId);
        }
        renderSettingsDrawer();
    }

    function deactivateDraftHata(hataId) {
        const list = state.draftEnabledHataOrder;
        if (!list || list.length <= 1) return;
        state.draftEnabledHataOrder = list.filter((id) => id !== hataId);
        renderSettingsDrawer();
    }

    // =========================================================================
    // ドラッグ&ドロップ（色設定 & レッスン並べ替え）
    // =========================================================================

    let draggedHataId = null;

    function attachHataChipDragEvents(chip) {
        chip.addEventListener("dragstart", (e) => {
            draggedHataId = Number.parseInt(chip.dataset.hataId, 10);
            chip.classList.add("is-dragging");
            if (e.dataTransfer) {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", String(draggedHataId));
            }
        });

        chip.addEventListener("dragend", () => {
            draggedHataId = null;
            chip.classList.remove("is-dragging");
            dom.activeHataEditor.classList.remove("is-dragover");
            dom.inactiveHataEditor.classList.remove("is-dragover");
        });

        chip.addEventListener("dragover", (e) => {
            if (draggedHataId === null || chip.dataset.zone !== "active") return;
            e.preventDefault();
        });

        chip.addEventListener("drop", (e) => {
            if (draggedHataId === null || chip.dataset.zone !== "active") return;
            e.preventDefault();
            e.stopPropagation();
            const targetId = Number.parseInt(chip.dataset.hataId, 10);
            if (targetId === draggedHataId) return;
            const list = state.draftEnabledHataOrder;
            const targetIdx = list.indexOf(targetId);
            activateDraftHata(draggedHataId, targetIdx);
        });
    }

    function setupDropZone(zoneEl, zoneType) {
        zoneEl.addEventListener("dragover", (e) => {
            if (draggedHataId === null) return;
            e.preventDefault();
            zoneEl.classList.add("is-dragover");
        });

        zoneEl.addEventListener("dragleave", (e) => {
            if (!zoneEl.contains(e.relatedTarget)) {
                zoneEl.classList.remove("is-dragover");
            }
        });

        zoneEl.addEventListener("drop", (e) => {
            if (draggedHataId === null) return;
            e.preventDefault();
            zoneEl.classList.remove("is-dragover");
            if (zoneType === "active") {
                activateDraftHata(draggedHataId);
            } else {
                deactivateDraftHata(draggedHataId);
            }
        });
    }

    let draggedRowIndex = null;

    function attachLessonRowDragEvents(li, rowIndex) {
        li.addEventListener("dragstart", (e) => {
            draggedRowIndex = rowIndex;
            li.classList.add("is-dragging");
            if (e.dataTransfer) {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", String(rowIndex));
            }
        });

        li.addEventListener("dragend", () => {
            draggedRowIndex = null;
            li.classList.remove("is-dragging");
        });

        li.addEventListener("dragover", (e) => {
            if (draggedRowIndex === null || draggedRowIndex === rowIndex) return;
            e.preventDefault();
            li.classList.add("is-dragover");
        });

        li.addEventListener("dragleave", () => {
            li.classList.remove("is-dragover");
        });

        li.addEventListener("drop", (e) => {
            if (draggedRowIndex === null || draggedRowIndex === rowIndex) return;
            e.preventDefault();
            li.classList.remove("is-dragover");
            moveLessonRow(draggedRowIndex, rowIndex);
        });
    }

    // =========================================================================
    // イベント登録・初期化
    // =========================================================================

    function bindEvents() {
        dom.settingsButton.addEventListener("click", () => {
            state.draftEnabledHataOrder = [...state.enabledHataOrder];
            state.isSettingsOpen = true;
            renderSettingsDrawer();
        });

        dom.saveSettingsButton.addEventListener("click", () => {
            state.enabledHataOrder = sanitizeHataOrder(state.draftEnabledHataOrder);
            state.draftEnabledHataOrder = null;
            state.isSettingsOpen = false;
            saveSettings(state.enabledHataOrder, state.janNum);
            renderActiveHataSummary();
            renderSettingsDrawer();
            if (state.selectedModeIndex !== null) {
                regenerateLessons();
            }
        });

        dom.cancelSettingsButton.addEventListener("click", () => {
            state.draftEnabledHataOrder = null;
            state.isSettingsOpen = false;
            renderSettingsDrawer();
        });

        dom.recoverSettingsButton.addEventListener("click", () => {
            state.enabledHataOrder = [...DEFAULT_ENABLED_HATA_ORDER];
            state.draftEnabledHataOrder = null;
            state.isSettingsOpen = false;
            saveSettings(state.enabledHataOrder, state.janNum);
            renderActiveHataSummary();
            renderSettingsDrawer();
            if (state.selectedModeIndex !== null) {
                regenerateLessons();
            }
        });

        dom.printLesson.addEventListener("click", () => window.print());

        dom.refreshLesson.addEventListener("click", () => {
            state.janNum = state.generatedJanNum;
            renderJanButtons();
            regenerateLessons();
        });

        dom.resetHighlightButton.addEventListener("click", resetAllHighlights);

        dom.toggleHandleButton.addEventListener("click", () => {
            state.isSortMode = !state.isSortMode;
            renderLessons();
        });

        setupDropZone(dom.activeHataEditor, "active");
        setupDropZone(dom.inactiveHataEditor, "inactive");
    }

    function init() {
        bindEvents();
        renderActiveHataSummary();
        renderSettingsDrawer();
        renderJanButtons();
        renderLessonModeButtons();
        renderLessons();
    }

    init();
})();
