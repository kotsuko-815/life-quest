    (function () {
      const STORAGE_KEYS = {
        player: "LIFE_QUEST_PLAYER_V1",
        exp: "LIFE_QUEST_EXP_V1",
        quests: "LIFE_QUEST_ACTIVE_QUESTS_V1",
        cleared: "LIFE_QUEST_CLEARED_QUESTS_V1",
        weekly: "LIFE_QUEST_WEEKLY_QUESTS_V1",
        wishes: "LIFE_QUEST_WISH_LIST_V1",
        ui: "LIFE_QUEST_UI_V1"
      };

      const CATEGORY_META = {
        STUDY: { icon: "📘", label: "STUDY" },
        LIFE: { icon: "🏠", label: "LIFE" },
        SHOPPING: { icon: "🛍️", label: "SHOPPING" },
        GROWTH: { icon: "🌱", label: "GROWTH" },
        HOBBY: { icon: "🎲", label: "HOBBY" }
      };

      const PRIORITY_META = {
        HIGH: { label: "HIGH（最優先）", short: "HIGH", rank: 0 },
        NORMAL: { label: "NORMAL（通常）", short: "NORMAL", rank: 1 },
        LOW: { label: "LOW（低優先）", short: "LOW", rank: 2 }
      };

      const WISH_STATUS_META = {
        WISH: { icon: "✨", label: "WISH", full: "✨ WISH（いつか欲しい）", rank: 0 },
        CONSIDERING: { icon: "🔍", label: "CONSIDERING", full: "🔍 CONSIDERING（検討中）", rank: 1 },
        PLANNING: { icon: "🗺️", label: "PLANNING", full: "🗺️ PLANNING（計画中）", rank: 2 },
        GET: { icon: "👑", label: "GET!", full: "👑 GET!（購入済み・達成済み）", rank: 3 }
      };

      function getJstNow() {
        const now = new Date();
        const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
        return new Date(utcMs + 9 * 3600000);
      }

      function formatJstDateString(dateObj) {
        const y = dateObj.getFullYear();
        const m = String(dateObj.getMonth() + 1).padStart(2, "0");
        const d = String(dateObj.getDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
      }

      function formatJstDisplayDate(dateObj) {
        const days = ["日", "月", "火", "水", "木", "金", "土"];
        const y = dateObj.getFullYear();
        const m = String(dateObj.getMonth() + 1).padStart(2, "0");
        const d = String(dateObj.getDate()).padStart(2, "0");
        return `${y}/${m}/${d} (${days[dateObj.getDay()]})`;
      }

      function getJstWeekStartKey(dateObj) {
        const copy = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
        const day = copy.getDay();
        const diff = day === 0 ? -6 : 1 - day;
        copy.setDate(copy.getDate() + diff);
        return formatJstDateString(copy);
      }

      function safeReadJson(key, fallback) {
        try {
          const raw = localStorage.getItem(key);
          if (!raw) return fallback;
          const parsed = JSON.parse(raw);
          return parsed ?? fallback;
        } catch {
          return fallback;
        }
      }

      function safeWriteJson(key, value) {
        try {
          localStorage.setItem(key, JSON.stringify(value));
        } catch {
          showToast("保存容量の上限に達したため一部画像を保存できませんでした");
        }
      }

      function compressImageFileToDataUrl(file, maxSide = 640, quality = 0.78) {
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => {
            const img = new Image();
            img.onload = () => {
              let w = img.width;
              let h = img.height;
              if (w > maxSide || h > maxSide) {
                if (w >= h) {
                  h = Math.round((h * maxSide) / w);
                  w = maxSide;
                } else {
                  w = Math.round((w * maxSide) / h);
                  h = maxSide;
                }
              }
              const canvas = document.createElement("canvas");
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext("2d");
              if (!ctx) {
                resolve(typeof reader.result === "string" ? reader.result : "");
                return;
              }
              ctx.drawImage(img, 0, 0, w, h);
              try {
                resolve(canvas.toDataURL("image/jpeg", quality));
              } catch {
                resolve(typeof reader.result === "string" ? reader.result : "");
              }
            };
            img.onerror = () => resolve(typeof reader.result === "string" ? reader.result : "");
            img.src = typeof reader.result === "string" ? reader.result : "";
          };
          reader.onerror = () => resolve("");
          reader.readAsDataURL(file);
        });
      }

      const defaultPlayer = { name: "旅人" };
      const defaultExp = { total: 0 };
      const defaultUi = {
        questFilter: "ALL",
        questSort: "MANUAL",
        wishFilter: "ALL",
        wishSort: "MANUAL",
        lastJstWeekKey: getJstWeekStartKey(getJstNow())
      };

      let player = safeReadJson(STORAGE_KEYS.player, defaultPlayer);
      let expData = safeReadJson(STORAGE_KEYS.exp, defaultExp);
      let activeQuests = safeReadJson(STORAGE_KEYS.quests, []);
      let clearedQuests = safeReadJson(STORAGE_KEYS.cleared, []);
      let weeklyQuests = safeReadJson(STORAGE_KEYS.weekly, []);
      let wishes = safeReadJson(STORAGE_KEYS.wishes, []);
      let uiState = { ...defaultUi, ...safeReadJson(STORAGE_KEYS.ui, defaultUi) };

      if (!player || typeof player.name !== "string") player = { ...defaultPlayer };
      if (!expData || typeof expData.total !== "number" || Number.isNaN(expData.total)) expData = { total: 0 };
      if (!Array.isArray(activeQuests)) activeQuests = [];
      if (!Array.isArray(clearedQuests)) clearedQuests = [];
      if (!Array.isArray(weeklyQuests)) weeklyQuests = [];
      if (!Array.isArray(wishes)) wishes = [];

      const currentJstWeekKey = getJstWeekStartKey(getJstNow());
      if (uiState.lastJstWeekKey !== currentJstWeekKey) {
        uiState.lastJstWeekKey = currentJstWeekKey;
        saveAll();
      }

      let editingQuestId = null;
      let editingWishId = null;
      let pendingWishImageDataUrl = "";
      let toastTimer = null;

      function calcLevel(totalExp) {
        const safe = Math.max(0, Math.floor(Number(totalExp) || 0));
        const level = Math.floor(safe / 100) + 1;
        const currentInLevel = safe % 100;
        const toNext = 100 - currentInLevel;
        return { level, currentInLevel, toNext };
      }

      function saveAll() {
        safeWriteJson(STORAGE_KEYS.player, player);
        safeWriteJson(STORAGE_KEYS.exp, { total: Math.max(0, Math.floor(expData.total || 0)) });
        safeWriteJson(STORAGE_KEYS.quests, activeQuests);
        safeWriteJson(STORAGE_KEYS.cleared, clearedQuests);
        safeWriteJson(STORAGE_KEYS.weekly, weeklyQuests);
        safeWriteJson(STORAGE_KEYS.wishes, wishes);
        safeWriteJson(STORAGE_KEYS.ui, uiState);
      }

      function showToast(message) {
        const el = document.getElementById("toastBanner");
        if (!el) return;
        el.textContent = message;
        el.classList.remove("hidden");
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
          el.classList.add("hidden");
        }, 2500);
      }

      function triggerCharacterReaction(isLevelUp) {
        const stage = document.getElementById("characterStage");
        if (!stage) return;
        stage.classList.remove("is-cheer", "is-levelup");
        void stage.offsetWidth;
        stage.classList.add(isLevelUp ? "is-levelup" : "is-cheer");
        setTimeout(() => {
          stage.classList.remove("is-cheer", "is-levelup");
        }, 650);
      }

      function grantExpOnce(recordObj, amount, labelText) {
        if (!recordObj || recordObj.expAwarded) {
          triggerCharacterReaction(false);
          showToast(`${labelText}（EXP獲得済み）`);
          return;
        }
        recordObj.expAwarded = true;
        const prevLevel = calcLevel(expData.total).level;
        expData.total = Math.max(0, Math.floor(expData.total || 0)) + amount;
        const nextLevel = calcLevel(expData.total).level;
        const banner = document.getElementById("levelupBanner");

        if (nextLevel > prevLevel) {
          triggerCharacterReaction(true);
          if (banner) {
            banner.textContent = `LEVEL UP! LV.${prevLevel} → LV.${nextLevel} に到達しました！`;
            banner.classList.remove("hidden");
          }
          showToast(`LEVEL UP! LV.${nextLevel} (+${amount} EXP)`);
        } else {
          triggerCharacterReaction(false);
          showToast(`${labelText} (+${amount} EXP)`);
        }
      }

      function renderStatus() {
        const jstNow = getJstNow();
        document.getElementById("todayDatePill").textContent = formatJstDisplayDate(jstNow);
        const nameInput = document.getElementById("playerNameInput");
        if (document.activeElement !== nameInput) {
          nameInput.value = player.name || "旅人";
        }

        const lvInfo = calcLevel(expData.total);
        document.getElementById("levelNum").textContent = String(lvInfo.level);
        document.getElementById("expSummary").textContent = `累計 EXP: ${expData.total}`;
        document.getElementById("expGaugeFill").style.width = `${lvInfo.currentInLevel}%`;
        document.getElementById("expCurrentText").textContent = `${lvInfo.currentInLevel} / 100 EXP`;
        document.getElementById("expNextText").textContent = `次のレベルまで ${lvInfo.toNext} EXP`;

        document.getElementById("clearedQuestCount").textContent = String(clearedQuests.length);
        document.getElementById("activeQuestCount").textContent = String(activeQuests.length);
        document.getElementById("wishCount").textContent = String(wishes.length);

        const weeklyDone = weeklyQuests.filter((w) => w.done).length;
        document.getElementById("weeklyProgressPill").textContent = `${weeklyDone} / ${weeklyQuests.length} 達成`;
        document.getElementById("weekPeriodLabel").textContent = `対象週（JST月曜開始）: ${currentJstWeekKey}〜`;
      }

      function getFilteredSortedActiveQuests() {
        let list = [...activeQuests];
        if (uiState.questFilter !== "ALL") {
          list = list.filter((q) => q.category === uiState.questFilter);
        }
        if (uiState.questSort === "PRIORITY") {
          list.sort((a, b) => (PRIORITY_META[a.priority]?.rank ?? 1) - (PRIORITY_META[b.priority]?.rank ?? 1));
        } else if (uiState.questSort === "DUE") {
          list.sort((a, b) => {
            if (!a.dueDate && !b.dueDate) return 0;
            if (!a.dueDate) return 1;
            if (!b.dueDate) return -1;
            return a.dueDate.localeCompare(b.dueDate);
          });
        }
        return list;
      }

      function isDueOverdue(dueDateStr) {
        if (!dueDateStr) return false;
        const todayStr = formatJstDateString(getJstNow());
        return dueDateStr < todayStr;
      }

      function renderActiveQuests() {
        const listEl = document.getElementById("activeQuestList");
        const emptyEl = document.getElementById("activeEmptyHint");
        listEl.innerHTML = "";

        const items = getFilteredSortedActiveQuests();
        emptyEl.style.display = items.length === 0 ? "block" : "none";

        const canDrag = uiState.questSort === "MANUAL" && uiState.questFilter === "ALL";

        items.forEach((q) => {
          const li = document.createElement("li");
          li.className = `quest-item ${q.important ? "is-important" : ""} ${canDrag ? "is-draggable" : ""}`;
          li.dataset.id = q.id;

          if (canDrag) {
            li.draggable = true;
            li.addEventListener("dragstart", () => li.classList.add("is-dragging"));
            li.addEventListener("dragend", () => li.classList.remove("is-dragging"));
            li.addEventListener("dragover", (e) => {
              e.preventDefault();
              const dragging = listEl.querySelector(".quest-item.is-dragging");
              if (!dragging || dragging === li) return;
              const rect = li.getBoundingClientRect();
              const after = e.clientY > rect.top + rect.height / 2;
              listEl.insertBefore(dragging, after ? li.nextSibling : li);
            });
            li.addEventListener("drop", () => {
              const ids = Array.from(listEl.querySelectorAll(".quest-item")).map((el) => el.dataset.id);
              const map = new Map(activeQuests.map((item) => [item.id, item]));
              const nextOrder = ids.map((id) => map.get(id)).filter(Boolean);
              if (nextOrder.length === activeQuests.length) {
                activeQuests = nextOrder;
                saveAll();
              }
            });
          }

          const topRow = document.createElement("div");
          topRow.className = "quest-row-top";

          const left = document.createElement("div");
          left.className = "quest-main-left";

          if (canDrag) {
            const handle = document.createElement("span");
            handle.className = "drag-handle";
            handle.textContent = "⋮⋮";
            handle.title = "ドラッグで並び替え";
            left.appendChild(handle);
          }

          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.className = "quest-checkbox";
          cb.checked = false;
          cb.title = "完了にする";
          cb.addEventListener("change", () => {
            if (!cb.checked) return;
            activeQuests = activeQuests.filter((item) => item.id !== q.id);
            const expGain = q.important ? 35 : 20;
            grantExpOnce(q, expGain, q.important ? "重要クエスト達成" : "クエスト達成");
            const clearedRecord = {
              ...q,
              completed: true,
              clearedAt: formatJstDisplayDate(getJstNow())
            };
            clearedQuests.unshift(clearedRecord);
            if (editingQuestId === q.id) editingQuestId = null;
            saveAll();
            renderAll();
          });
          left.appendChild(cb);

          const content = document.createElement("div");
          content.className = "quest-content";

          const titleEl = document.createElement("div");
          titleEl.className = "quest-title";
          titleEl.textContent = q.title;
          content.appendChild(titleEl);

          const badges = document.createElement("div");
          badges.className = "quest-badges";

          const catMeta = CATEGORY_META[q.category] || CATEGORY_META.STUDY;
          const catTag = document.createElement("span");
          catTag.className = `cat-tag cat-${catMeta.label}`;
          catTag.textContent = `${catMeta.icon} ${catMeta.label}`;
          badges.appendChild(catTag);

          const prioMeta = PRIORITY_META[q.priority] || PRIORITY_META.NORMAL;
          const prioTag = document.createElement("span");
          prioTag.className = `prio-tag ${prioMeta.short.toLowerCase()}`;
          prioTag.textContent = `優先度: ${prioMeta.short}`;
          badges.appendChild(prioTag);

          if (q.important) {
            const impTag = document.createElement("span");
            impTag.className = "important-tag";
            impTag.textContent = "★ 重要 (+35 EXP)";
            badges.appendChild(impTag);
          }

          if (q.dueDate) {
            const overdue = isDueOverdue(q.dueDate);
            const dueTag = document.createElement("span");
            dueTag.className = `due-tag ${overdue ? "is-overdue" : ""}`;
            dueTag.textContent = overdue ? `期限切れ: ${q.dueDate}` : `期限: ${q.dueDate}`;
            badges.appendChild(dueTag);
          }

          content.appendChild(badges);
          left.appendChild(content);
          topRow.appendChild(left);

          const actions = document.createElement("div");
          actions.className = "quest-actions";

          const editBtn = document.createElement("button");
          editBtn.type = "button";
          editBtn.className = "btn-soft";
          editBtn.textContent = editingQuestId === q.id ? "閉じる" : "編集";
          editBtn.addEventListener("click", () => {
            editingQuestId = editingQuestId === q.id ? null : q.id;
            renderActiveQuests();
          });

          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "btn-danger-soft";
          delBtn.textContent = "削除";
          delBtn.addEventListener("click", () => {
            if (!window.confirm(`「${q.title}」を削除しますか？`)) return;
            activeQuests = activeQuests.filter((item) => item.id !== q.id);
            if (editingQuestId === q.id) editingQuestId = null;
            saveAll();
            renderAll();
            showToast("クエストを削除しました");
          });

          actions.appendChild(editBtn);
          actions.appendChild(delBtn);
          topRow.appendChild(actions);
          li.appendChild(topRow);

          if (q.memo) {
            const memoEl = document.createElement("div");
            memoEl.className = "quest-memo";
            memoEl.textContent = q.memo;
            li.appendChild(memoEl);
          }

          if (editingQuestId === q.id) {
            li.appendChild(createQuestEditBox(q));
          }

          listEl.appendChild(li);
        });
      }

      function createQuestEditBox(q) {
        const box = document.createElement("div");
        box.className = "inline-edit-box";

        const titleInput = document.createElement("input");
        titleInput.type = "text";
        titleInput.className = "input-control";
        titleInput.value = q.title;
        titleInput.placeholder = "クエスト名";

        const grid = document.createElement("div");
        grid.className = "inline-edit-grid";

        const catSelect = document.createElement("select");
        catSelect.className = "select-control";
        Object.keys(CATEGORY_META).forEach((code) => {
          const opt = document.createElement("option");
          opt.value = code;
          opt.textContent = `${CATEGORY_META[code].icon} ${code}`;
          if (q.category === code) opt.selected = true;
          catSelect.appendChild(opt);
        });

        const prioSelect = document.createElement("select");
        prioSelect.className = "select-control";
        Object.keys(PRIORITY_META).forEach((code) => {
          const opt = document.createElement("option");
          opt.value = code;
          opt.textContent = PRIORITY_META[code].label;
          if (q.priority === code) opt.selected = true;
          prioSelect.appendChild(opt);
        });

        const dueInput = document.createElement("input");
        dueInput.type = "date";
        dueInput.className = "input-control";
        dueInput.value = q.dueDate || "";

        grid.appendChild(catSelect);
        grid.appendChild(prioSelect);
        grid.appendChild(dueInput);

        const memoTextarea = document.createElement("textarea");
        memoTextarea.className = "textarea-control";
        memoTextarea.value = q.memo || "";
        memoTextarea.placeholder = "メモ（任意）";

        const impLabel = document.createElement("label");
        impLabel.className = "important-check-label";
        const impCb = document.createElement("input");
        impCb.type = "checkbox";
        impCb.checked = Boolean(q.important);
        const impSpan = document.createElement("span");
        impSpan.textContent = "★ 重要クエスト";
        impLabel.appendChild(impCb);
        impLabel.appendChild(impSpan);

        const btnRow = document.createElement("div");
        btnRow.className = "inline-edit-actions";

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "btn-soft";
        cancelBtn.textContent = "キャンセル";
        cancelBtn.addEventListener("click", () => {
          editingQuestId = null;
          renderActiveQuests();
        });

        const saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "btn-gold";
        saveBtn.textContent = "保存";
        saveBtn.addEventListener("click", () => {
          const nextTitle = titleInput.value.trim();
          if (!nextTitle) {
            showToast("クエスト名を入力してください");
            return;
          }
          q.title = nextTitle;
          q.category = catSelect.value;
          q.priority = prioSelect.value;
          q.dueDate = dueInput.value;
          q.memo = memoTextarea.value.trim();
          q.important = impCb.checked;
          editingQuestId = null;
          saveAll();
          renderActiveQuests();
          showToast("クエストを更新しました");
        });

        btnRow.appendChild(cancelBtn);
        btnRow.appendChild(saveBtn);

        box.appendChild(titleInput);
        box.appendChild(grid);
        box.appendChild(memoTextarea);
        box.appendChild(impLabel);
        box.appendChild(btnRow);
        return box;
      }

      function renderClearedQuests() {
        const listEl = document.getElementById("clearedQuestList");
        const emptyEl = document.getElementById("clearedEmptyHint");
        listEl.innerHTML = "";
        emptyEl.style.display = clearedQuests.length === 0 ? "block" : "none";

        clearedQuests.forEach((q) => {
          const li = document.createElement("li");
          li.className = "quest-item clear-item";

          const topRow = document.createElement("div");
          topRow.className = "quest-row-top";

          const left = document.createElement("div");
          left.className = "quest-main-left";

          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.className = "quest-checkbox";
          cb.checked = true;
          cb.title = "未完了に戻す（EXPは取り消されません）";
          cb.addEventListener("change", () => {
            if (cb.checked) return;
            clearedQuests = clearedQuests.filter((item) => item.id !== q.id);
            activeQuests.unshift({
              ...q,
              completed: false,
              clearedAt: ""
            });
            saveAll();
            renderAll();
            showToast("未完了に戻しました（取得済みEXPは保持されます）");
          });

          const content = document.createElement("div");
          content.className = "quest-content";

          const titleEl = document.createElement("div");
          titleEl.className = "quest-title";
          titleEl.textContent = q.title;
          content.appendChild(titleEl);

          const badges = document.createElement("div");
          badges.className = "quest-badges";

          const catMeta = CATEGORY_META[q.category] || CATEGORY_META.STUDY;
          const catTag = document.createElement("span");
          catTag.className = `cat-tag cat-${catMeta.label}`;
          catTag.textContent = `${catMeta.icon} ${catMeta.label}`;
          badges.appendChild(catTag);

          const doneBadge = document.createElement("span");
          doneBadge.className = "cleared-badge";
          doneBadge.textContent = "達成済み";
          badges.appendChild(doneBadge);

          if (q.clearedAt) {
            const dateTag = document.createElement("span");
            dateTag.className = "due-tag";
            dateTag.textContent = `達成日: ${q.clearedAt}`;
            badges.appendChild(dateTag);
          }

          content.appendChild(badges);
          left.appendChild(cb);
          left.appendChild(content);
          topRow.appendChild(left);

          const actions = document.createElement("div");
          actions.className = "quest-actions";

          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "btn-danger-soft";
          delBtn.textContent = "削除";
          delBtn.addEventListener("click", () => {
            if (!window.confirm(`完了履歴「${q.title}」を削除しますか？`)) return;
            clearedQuests = clearedQuests.filter((item) => item.id !== q.id);
            saveAll();
            renderAll();
            showToast("完了履歴を削除しました");
          });

          actions.appendChild(delBtn);
          topRow.appendChild(actions);
          li.appendChild(topRow);
          listEl.appendChild(li);
        });
      }

      function renderWeeklyQuests() {
        const listEl = document.getElementById("weeklyQuestList");
        const emptyEl = document.getElementById("weeklyEmptyHint");
        listEl.innerHTML = "";
        emptyEl.style.display = weeklyQuests.length === 0 ? "block" : "none";

        weeklyQuests.forEach((w, idx) => {
          const li = document.createElement("li");
          li.className = `quest-item weekly-item ${w.done ? "is-done" : ""}`;

          const top = document.createElement("div");
          top.className = "quest-row-top";

          const left = document.createElement("div");
          left.className = "quest-main-left";

          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.className = "quest-checkbox";
          cb.checked = Boolean(w.done);
          cb.addEventListener("change", () => {
            const wasDone = Boolean(w.done);
            w.done = cb.checked;
            if (!wasDone && w.done) {
              grantExpOnce(w, 25, "週間クエスト達成");
            }
            saveAll();
            renderAll();
          });

          const titleEl = document.createElement("div");
          titleEl.className = "quest-title";
          titleEl.textContent = w.title;

          left.appendChild(cb);
          left.appendChild(titleEl);
          top.appendChild(left);

          const actions = document.createElement("div");
          actions.className = "quest-actions";

          if (idx > 0) {
            const upBtn = document.createElement("button");
            upBtn.type = "button";
            upBtn.className = "btn-soft";
            upBtn.textContent = "↑";
            upBtn.title = "上へ移動";
            upBtn.addEventListener("click", () => {
              [weeklyQuests[idx - 1], weeklyQuests[idx]] = [weeklyQuests[idx], weeklyQuests[idx - 1]];
              saveAll();
              renderWeeklyQuests();
            });
            actions.appendChild(upBtn);
          }

          if (idx < weeklyQuests.length - 1) {
            const downBtn = document.createElement("button");
            downBtn.type = "button";
            downBtn.className = "btn-soft";
            downBtn.textContent = "↓";
            downBtn.title = "下へ移動";
            downBtn.addEventListener("click", () => {
              [weeklyQuests[idx], weeklyQuests[idx + 1]] = [weeklyQuests[idx + 1], weeklyQuests[idx]];
              saveAll();
              renderWeeklyQuests();
            });
            actions.appendChild(downBtn);
          }

          const editBtn = document.createElement("button");
          editBtn.type = "button";
          editBtn.className = "btn-soft";
          editBtn.textContent = "編集";
          editBtn.addEventListener("click", () => {
            const nextTitle = window.prompt("週間クエストを編集", w.title);
            if (nextTitle === null) return;
            const trimmed = nextTitle.trim();
            if (!trimmed) return;
            w.title = trimmed;
            saveAll();
            renderWeeklyQuests();
            showToast("週間クエストを更新しました");
          });

          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "btn-danger-soft";
          delBtn.textContent = "削除";
          delBtn.addEventListener("click", () => {
            if (!window.confirm(`週間クエスト「${w.title}」を削除しますか？`)) return;
            weeklyQuests = weeklyQuests.filter((item) => item.id !== w.id);
            saveAll();
            renderAll();
            showToast("週間クエストを削除しました");
          });

          actions.appendChild(editBtn);
          actions.appendChild(delBtn);
          top.appendChild(actions);
          li.appendChild(top);
          listEl.appendChild(li);
        });
      }

      function getFilteredSortedWishes() {
        let list = [...wishes];
        if (uiState.wishFilter !== "ALL") {
          list = list.filter((item) => item.status === uiState.wishFilter);
        }
        if (uiState.wishSort === "PRIORITY") {
          list.sort((a, b) => (PRIORITY_META[a.priority]?.rank ?? 1) - (PRIORITY_META[b.priority]?.rank ?? 1));
        } else if (uiState.wishSort === "STATUS") {
          list.sort((a, b) => (WISH_STATUS_META[a.status]?.rank ?? 0) - (WISH_STATUS_META[b.status]?.rank ?? 0));
        }
        return list;
      }

      function renderWishes() {
        const gridEl = document.getElementById("wishGrid");
        const emptyEl = document.getElementById("wishEmptyHint");
        gridEl.innerHTML = "";

        const items = getFilteredSortedWishes();
        emptyEl.style.display = items.length === 0 ? "block" : "none";

        items.forEach((wish) => {
          const isGot = wish.status === "GET";
          const card = document.createElement("article");
          card.className = `wish-card ${isGot ? "is-got" : ""}`;

          const media = document.createElement("div");
          media.className = "wish-media";

          const imgSrc = wish.imageDataUrl || wish.imageUrl || "";
          if (imgSrc) {
            const img = document.createElement("img");
            img.src = imgSrc;
            img.alt = wish.title;
            img.addEventListener("error", () => {
              img.remove();
              media.appendChild(createWishPlaceholder(wish.title));
            });
            media.appendChild(img);
          } else {
            media.appendChild(createWishPlaceholder(wish.title));
          }

          const body = document.createElement("div");
          body.className = "wish-body";

          const metaTop = document.createElement("div");
          metaTop.className = "wish-meta-top";

          const stMeta = WISH_STATUS_META[wish.status] || WISH_STATUS_META.WISH;
          const stBadge = document.createElement("span");
          stBadge.className = `wish-status-badge ${isGot ? "status-GET" : ""}`;
          stBadge.textContent = isGot ? "👑 GET!（購入済み・達成済み）" : stMeta.full;
          metaTop.appendChild(stBadge);

          const catMeta = CATEGORY_META[wish.category] || CATEGORY_META.HOBBY;
          const catTag = document.createElement("span");
          catTag.className = `cat-tag cat-${catMeta.label}`;
          catTag.textContent = `${catMeta.icon} ${catMeta.label}`;
          metaTop.appendChild(catTag);

          const prioMeta = PRIORITY_META[wish.priority] || PRIORITY_META.NORMAL;
          const prioTag = document.createElement("span");
          prioTag.className = `prio-tag ${prioMeta.short.toLowerCase()}`;
          prioTag.textContent = prioMeta.short;
          metaTop.appendChild(prioTag);

          const titleEl = document.createElement("h3");
          titleEl.className = "wish-title";
          titleEl.textContent = wish.title;

          const priceEl = document.createElement("div");
          priceEl.className = "wish-price";
          priceEl.textContent = wish.price ? `予算・価格: ${wish.price}` : "予算・価格: 未設定";

          body.appendChild(metaTop);
          body.appendChild(titleEl);
          body.appendChild(priceEl);

          if (wish.memo) {
            const memoEl = document.createElement("p");
            memoEl.className = "wish-memo";
            memoEl.textContent = wish.memo;
            body.appendChild(memoEl);
          }

          const footer = document.createElement("div");
          footer.className = "wish-footer";

          const statusSelect = document.createElement("select");
          statusSelect.className = "select-control";
          statusSelect.style.width = "auto";
          statusSelect.style.padding = "5px 8px";
          statusSelect.style.fontSize = "12px";
          Object.keys(WISH_STATUS_META).forEach((code) => {
            const opt = document.createElement("option");
            opt.value = code;
            opt.textContent = WISH_STATUS_META[code].full;
            if (wish.status === code) opt.selected = true;
            statusSelect.appendChild(opt);
          });
          statusSelect.addEventListener("change", () => {
            wish.status = statusSelect.value;
            saveAll();
            renderWishes();
            showToast("ステータスを更新しました");
          });

          const rightBtns = document.createElement("div");
          rightBtns.className = "quest-actions";

          const editBtn = document.createElement("button");
          editBtn.type = "button";
          editBtn.className = "btn-soft";
          editBtn.textContent = editingWishId === wish.id ? "閉じる" : "編集";
          editBtn.addEventListener("click", () => {
            editingWishId = editingWishId === wish.id ? null : wish.id;
            renderWishes();
          });

          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "btn-danger-soft";
          delBtn.textContent = "削除";
          delBtn.addEventListener("click", () => {
            if (!window.confirm(`「${wish.title}」をWISH LISTから削除しますか？`)) return;
            wishes = wishes.filter((item) => item.id !== wish.id);
            if (editingWishId === wish.id) editingWishId = null;
            saveAll();
            renderAll();
            showToast("ウィッシュを削除しました");
          });

          rightBtns.appendChild(editBtn);
          rightBtns.appendChild(delBtn);

          footer.appendChild(statusSelect);
          footer.appendChild(rightBtns);

          card.appendChild(media);
          card.appendChild(body);
          card.appendChild(footer);

          if (editingWishId === wish.id) {
            card.appendChild(createWishEditBox(wish));
          }

          gridEl.appendChild(card);
        });
      }

      function createWishPlaceholder(titleText) {
        const div = document.createElement("div");
        div.className = "wish-placeholder";
        const icon = document.createElement("div");
        icon.className = "wish-placeholder-icon";
        icon.textContent = "✦";
        const label = document.createElement("div");
        label.className = "wish-placeholder-label";
        label.textContent = `TREASURE ARCHIVE // ${titleText.slice(0, 18)}`;
        div.appendChild(icon);
        div.appendChild(label);
        return div;
      }

      function createWishEditBox(wish) {
        const box = document.createElement("div");
        box.className = "inline-edit-box";
        box.style.margin = "0 14px 14px";

        const titleInput = document.createElement("input");
        titleInput.type = "text";
        titleInput.className = "input-control";
        titleInput.value = wish.title;
        titleInput.placeholder = "アイテム名・願いごと";

        const priceInput = document.createElement("input");
        priceInput.type = "text";
        priceInput.className = "input-control";
        priceInput.value = wish.price || "";
        priceInput.placeholder = "価格・予算";

        const grid = document.createElement("div");
        grid.className = "inline-edit-grid";

        const catSelect = document.createElement("select");
        catSelect.className = "select-control";
        Object.keys(CATEGORY_META).forEach((code) => {
          const opt = document.createElement("option");
          opt.value = code;
          opt.textContent = `${CATEGORY_META[code].icon} ${code}`;
          if (wish.category === code) opt.selected = true;
          catSelect.appendChild(opt);
        });

        const prioSelect = document.createElement("select");
        prioSelect.className = "select-control";
        Object.keys(PRIORITY_META).forEach((code) => {
          const opt = document.createElement("option");
          opt.value = code;
          opt.textContent = PRIORITY_META[code].label;
          if (wish.priority === code) opt.selected = true;
          prioSelect.appendChild(opt);
        });

        const stSelect = document.createElement("select");
        stSelect.className = "select-control";
        Object.keys(WISH_STATUS_META).forEach((code) => {
          const opt = document.createElement("option");
          opt.value = code;
          opt.textContent = WISH_STATUS_META[code].full;
          if (wish.status === code) opt.selected = true;
          stSelect.appendChild(opt);
        });

        grid.appendChild(catSelect);
        grid.appendChild(prioSelect);
        grid.appendChild(stSelect);

        const imgUrlInput = document.createElement("input");
        imgUrlInput.type = "url";
        imgUrlInput.className = "input-control";
        imgUrlInput.value = wish.imageUrl || "";
        imgUrlInput.placeholder = "画像URL（変更する場合）";

        const fileInput = document.createElement("input");
        fileInput.type = "file";
        fileInput.accept = "image/*";
        fileInput.className = "input-control";
        let localEditedImage = wish.imageDataUrl || "";
        fileInput.addEventListener("change", async (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          localEditedImage = await compressImageFileToDataUrl(file);
          showToast("画像を軽量化して読み込みました");
        });

        const memoInput = document.createElement("input");
        memoInput.type = "text";
        memoInput.className = "input-control";
        memoInput.value = wish.memo || "";
        memoInput.placeholder = "メモ";

        const actions = document.createElement("div");
        actions.className = "inline-edit-actions";

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "btn-soft";
        cancelBtn.textContent = "キャンセル";
        cancelBtn.addEventListener("click", () => {
          editingWishId = null;
          renderWishes();
        });

        const saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "btn-gold";
        saveBtn.textContent = "保存";
        saveBtn.addEventListener("click", () => {
          const nextTitle = titleInput.value.trim();
          if (!nextTitle) {
            showToast("アイテム名を入力してください");
            return;
          }
          wish.title = nextTitle;
          wish.price = priceInput.value.trim();
          wish.category = catSelect.value;
          wish.priority = prioSelect.value;
          wish.status = stSelect.value;
          wish.imageUrl = imgUrlInput.value.trim();
          if (localEditedImage) wish.imageDataUrl = localEditedImage;
          wish.memo = memoInput.value.trim();
          editingWishId = null;
          saveAll();
          renderWishes();
          showToast("ウィッシュを更新しました");
        });

        actions.appendChild(cancelBtn);
        actions.appendChild(saveBtn);

        box.appendChild(titleInput);
        box.appendChild(priceInput);
        box.appendChild(grid);
        box.appendChild(imgUrlInput);
        box.appendChild(fileInput);
        box.appendChild(memoInput);
        box.appendChild(actions);
        return box;
      }

      function renderAll() {
        renderStatus();
        renderActiveQuests();
        renderClearedQuests();
        renderWeeklyQuests();
        renderWishes();
      }

      document.getElementById("playerNameInput").addEventListener("input", (e) => {
        player.name = e.target.value.trim() || "旅人";
        saveAll();
      });

      document.getElementById("questForm").addEventListener("submit", (e) => {
        e.preventDefault();
        const titleEl = document.getElementById("questTitleInput");
        const title = titleEl.value.trim();
        if (!title) return;

        const record = {
          id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title,
          category: document.getElementById("questCategorySelect").value,
          priority: document.getElementById("questPrioritySelect").value,
          dueDate: document.getElementById("questDueInput").value,
          memo: document.getElementById("questMemoInput").value.trim(),
          important: document.getElementById("questImportantInput").checked,
          completed: false,
          clearedAt: "",
          expAwarded: false
        };

        activeQuests.unshift(record);
        titleEl.value = "";
        document.getElementById("questDueInput").value = "";
        document.getElementById("questMemoInput").value = "";
        document.getElementById("questImportantInput").checked = false;

        saveAll();
        renderAll();
        showToast("クエストを追加しました");
      });

      document.querySelectorAll("#categoryFilterPills .filter-pill").forEach((btn) => {
        btn.addEventListener("click", () => {
          document.querySelectorAll("#categoryFilterPills .filter-pill").forEach((b) => b.classList.remove("is-active"));
          btn.classList.add("is-active");
          uiState.questFilter = btn.dataset.cat;
          saveAll();
          renderActiveQuests();
        });
      });

      document.querySelectorAll(".sort-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          document.querySelectorAll(".sort-btn").forEach((b) => b.classList.remove("is-active"));
          btn.classList.add("is-active");
          uiState.questSort = btn.dataset.sort;
          saveAll();
          renderActiveQuests();
        });
      });

      document.getElementById("clearCompletedBtn").addEventListener("click", () => {
        if (clearedQuests.length === 0) {
          showToast("整理する完了履歴はありません");
          return;
        }
        if (!window.confirm("完了済みクエストの履歴をまとめて整理（削除）しますか？\n※累計クリア数や取得済みEXPは維持されます。")) return;
        clearedQuests = [];
        saveAll();
        renderClearedQuests();
        showToast("完了履歴を整理しました");
      });

      document.getElementById("weeklyForm").addEventListener("submit", (e) => {
        e.preventDefault();
        const input = document.getElementById("weeklyTitleInput");
        const title = input.value.trim();
        if (!title) return;

        weeklyQuests.push({
          id: `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title,
          done: false,
          expAwarded: false
        });

        input.value = "";
        saveAll();
        renderAll();
        showToast("週間クエストを追加しました");
      });

      document.getElementById("wishImageFileInput").addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) {
          pendingWishImageDataUrl = "";
          document.getElementById("wishImagePreviewNote").textContent = "画像未設定時はファンタジー風プレースホルダーを表示";
          return;
        }
        pendingWishImageDataUrl = await compressImageFileToDataUrl(file);
        document.getElementById("wishImagePreviewNote").textContent = `選択中（軽量化済）: ${file.name}`;
      });

      document.getElementById("wishForm").addEventListener("submit", (e) => {
        e.preventDefault();
        const titleEl = document.getElementById("wishTitleInput");
        const title = titleEl.value.trim();
        if (!title) return;

        const urlVal = document.getElementById("wishImageUrlInput").value.trim();

        wishes.unshift({
          id: `wish-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title,
          price: document.getElementById("wishPriceInput").value.trim(),
          category: document.getElementById("wishCategorySelect").value,
          priority: document.getElementById("wishPrioritySelect").value,
          status: document.getElementById("wishStatusSelect").value,
          imageUrl: urlVal,
          imageDataUrl: pendingWishImageDataUrl,
          memo: document.getElementById("wishMemoInput").value.trim()
        });

        titleEl.value = "";
        document.getElementById("wishPriceInput").value = "";
        document.getElementById("wishImageUrlInput").value = "";
        document.getElementById("wishImageFileInput").value = "";
        document.getElementById("wishMemoInput").value = "";
        pendingWishImageDataUrl = "";
        document.getElementById("wishImagePreviewNote").textContent = "画像未設定時はファンタジー風プレースホルダーを表示";

        saveAll();
        renderAll();
        showToast("WISH LISTに追加しました");
      });

      document.querySelectorAll("#wishStatusFilterPills .filter-pill").forEach((btn) => {
        btn.addEventListener("click", () => {
          document.querySelectorAll("#wishStatusFilterPills .filter-pill").forEach((b) => b.classList.remove("is-active"));
          btn.classList.add("is-active");
          uiState.wishFilter = btn.dataset.wstatus;
          saveAll();
          renderWishes();
        });
      });

      document.querySelectorAll(".wsort-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          document.querySelectorAll(".wsort-btn").forEach((b) => b.classList.remove("is-active"));
          btn.classList.add("is-active");
          uiState.wishSort = btn.dataset.wsort;
          saveAll();
          renderWishes();
        });
      });

      document.getElementById("exportJsonBtn").addEventListener("click", () => {
        const payload = {
          app: "LIFE_QUEST",
          version: 1,
          exportedAt: new Date().toISOString(),
          player,
          exp: expData,
          activeQuests,
          clearedQuests,
          weeklyQuests,
          wishes,
          ui: uiState
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `life-quest-backup-${formatJstDateString(getJstNow())}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast("JSONバックアップを書き出しました");
      });

      document.getElementById("importJsonInput").addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const data = JSON.parse(String(reader.result || ""));
            if (!data || typeof data !== "object") throw new Error("invalid");
            if (data.player && typeof data.player.name === "string") player = { name: data.player.name };
            if (data.exp && typeof data.exp.total === "number") expData = { total: Math.max(0, Math.floor(data.exp.total)) };
            if (Array.isArray(data.activeQuests)) activeQuests = data.activeQuests;
            if (Array.isArray(data.clearedQuests)) clearedQuests = data.clearedQuests;
            if (Array.isArray(data.weeklyQuests)) weeklyQuests = data.weeklyQuests;
            if (Array.isArray(data.wishes)) wishes = data.wishes;
            if (data.ui && typeof data.ui === "object") uiState = { ...uiState, ...data.ui };
            saveAll();
            renderAll();
            showToast("JSONバックアップを読み込みました");
          } catch {
            showToast("JSONファイルの読み込みに失敗しました");
          } finally {
            e.target.value = "";
          }
        };
        reader.readAsText(file);
      });

      document.getElementById("resetAllBtn").addEventListener("click", () => {
        if (!window.confirm("LIFE QUESTの全データ（冒険者名・EXP・各クエスト・WISH LIST）を初期化しますか？\nこの操作は元に戻せません。")) {
          return;
        }
        player = { ...defaultPlayer };
        expData = { ...defaultExp };
        activeQuests = [];
        clearedQuests = [];
        weeklyQuests = [];
        wishes = [];
        uiState = { ...defaultUi, lastJstWeekKey: getJstWeekStartKey(getJstNow()) };
        editingQuestId = null;
        editingWishId = null;
        document.getElementById("levelupBanner").classList.add("hidden");
        saveAll();
        renderAll();
        showToast("データを初期化しました");
      });

      renderAll();
    })();
