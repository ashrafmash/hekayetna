/* =============================================================================
   حكايتنا — Hekayetna · app.js
   كل المنطق هنا: شاشات، محرّك لكل لعبة، مؤقّت، تخزين محلي بسيط.

   مبدأ الخصوصية: مفيش أي طلب شبكة، ومفيش حفظ لاختيارات اللعب.
   اللي بيتحفظ في localStorage: بوابة السن، الأسماء، وآخر مستوى اتستخدم.

   طريقة إضافة لعبة جديدة:
   ١) ضيف بياناتها في content.js
   ٢) اكتب محرّك صغير هنا (زي اللي تحت) بيرجّع { mount, restart, unmount }
   ٣) سجّله في ENGINES، وضيفها في games جوه content.js
   ========================================================================== */
(function () {
  "use strict";

  const C = window.CONTENT;
  const STORE_KEY = "hekayetna.v1";

  /* ---------------------------------------------------------------------------
     الحالة
     ------------------------------------------------------------------------ */
  const state = {
    settings: loadSettings(), // { gate, names:[a,b], level, installDismissed }
    game: null,               // { id, level, engine }
    decks: new Map(),         // أكياس السحب (deck) لكل لعبة+مستوى
    installEvent: null,
    handoffCb: null,
  };

  function loadSettings() {
    const base = { gate: false, names: ["حبيبي", "حبيبتي"], level: "d", installDismissed: false };
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return base;
      const saved = JSON.parse(raw);
      return {
        gate: !!saved.gate,
        names: Array.isArray(saved.names) && saved.names.length === 2 ? saved.names : base.names,
        level: ["l", "d", "n"].includes(saved.level) ? saved.level : "d",
        installDismissed: !!saved.installDismissed,
      };
    } catch (e) {
      return base;
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state.settings));
    } catch (e) {
      /* التخزين ممكن يكون مقفول — اللعبة بتشتغل عادي من غير حفظ */
    }
  }

  const p = (i) => state.settings.names[i];
  const other = (i) => state.settings.names[1 - i];

  /* ---------------------------------------------------------------------------
     أدوات صغيرة
     ------------------------------------------------------------------------ */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[c]);
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /* كيس سحب: بيخلّص كل المحتوى قبل ما يعيده تاني، فمفيش تكرار في الجلسة */
  function deck(key, items) {
    if (!state.decks.has(key)) state.decks.set(key, { items: items, bag: [] });
    const d = state.decks.get(key);
    return {
      draw() {
        if (!d.bag.length) d.bag = shuffle(d.items);
        return d.bag.pop();
      },
      drawMany(n) {
        const out = [];
        for (let i = 0; i < n && i < d.items.length; i++) out.push(this.draw());
        return out;
      },
    };
  }

  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove("on"), 2200);
  }

  /* بعض المحرّكات (كانفس) بتحتاج مقاس حقيقي للعنصر، والشاشة بتكون لسه مخفية
     وقت الـmount، فبنستنى أول فريم فيه مقاس فعلي بدل ما نقيس صفر. */
  function whenSized(el, cb) {
    const tryRun = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) {
        cb(r);
        return true;
      }
      return false;
    };
    if (tryRun()) return;
    let tries = 0;
    const tick = () => {
      if (tryRun() || ++tries > 90) return;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function showScreen(name) {
    $$(".screen").forEach((s) => s.classList.toggle("active", s.id === "screen-" + name));
    window.scrollTo(0, 0);
  }

  function vibrate(ms) {
    if (navigator.vibrate) navigator.vibrate(ms);
  }

  function fmtTime(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m + ":" + String(s).padStart(2, "0");
  }

  /* صوت تنبيه قصير بالـ WebAudio (مفيش ملفات صوت) */
  function beep(times) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const n = times || 2;
      for (let i = 0; i < n; i++) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "sine";
        o.frequency.value = 660;
        g.gain.value = 0.0001;
        o.connect(g).connect(ctx.destination);
        const t0 = ctx.currentTime + i * 0.35;
        g.gain.exponentialRampToValueAtTime(0.12, t0 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
        o.start(t0);
        o.stop(t0 + 0.3);
      }
      setTimeout(() => ctx.close(), 200 + n * 400);
    } catch (e) {
      /* الصوت مش أساسي */
    }
  }

  /* مؤقّت بسيط: بيعد تنازلي، أو بيعد طالع لو الوقت مفتوح (total = 0) */
  function createTimer(onPaint, onDone) {
    let t = null;
    const api = {
      start(total) {
        api.stop();
        t = { sec: total || 0, open: !total, last: Date.now(), id: null };
        t.id = setInterval(() => {
          const now = Date.now();
          const dt = Math.floor((now - t.last) / 1000);
          if (dt >= 1) {
            t.last += dt * 1000;
            t.sec = t.open ? t.sec + dt : Math.max(0, t.sec - dt);
            onPaint(t.sec);
            if (!t.open && t.sec === 0) {
              api.stop();
              onDone();
            }
          }
        }, 250);
        onPaint(t.sec);
      },
      stop() {
        if (t && t.id) clearInterval(t.id);
        t = null;
      },
      running() {
        return !!t;
      },
      secs() {
        return t ? t.sec : 0;
      },
    };
    return api;
  }

  /* ---------------------------------------------------------------------------
     شاشة تسليم الموبايل
     ------------------------------------------------------------------------ */
  function handoff(name, note, cb) {
    $("#handoff-name").textContent = name;
    $("#handoff-note").textContent = note || "متخلّيش حد يبص على الشاشة";
    $("#handoff-go").textContent = "أنا " + name + "، يلا";
    state.handoffCb = cb;
    $("#handoff").classList.add("on");
  }

  $("#handoff-go").addEventListener("click", () => {
    $("#handoff").classList.remove("on");
    const cb = state.handoffCb;
    state.handoffCb = null;
    if (cb) cb();
  });

  /* ---------------------------------------------------------------------------
     شريط المستويات
     ------------------------------------------------------------------------ */
  function renderLevelBar() {
    const bar = $("#level-bar");
    const cur = state.game ? state.game.level : state.settings.level;
    bar.innerHTML = C.levels
      .map(
        (l) =>
          `<button data-level="${l.id}" class="${l.id === cur ? "on" : ""}" aria-pressed="${l.id === cur}">
             <span aria-hidden="true">${l.emoji}</span>${esc(l.label)}
           </button>`
      )
      .join("");
    $$("#level-bar button").forEach((b) =>
      b.addEventListener("click", () => {
        const lv = b.dataset.level;
        if (state.game && lv === state.game.level) return;
        state.settings.level = lv;
        saveSettings();
        startGame(state.game.id, lv);
        toast("المستوى: " + C.levels.find((l) => l.id === lv).label);
      })
    );
  }

  /* ===========================================================================
     محرّكات الألعاب — كل واحد بيرجّع { mount, restart, unmount }
     ======================================================================== */

  /* ===== ١) على نفس الموجة ===== */
  function waveEngine(root, level) {
    const catDeck = deck("wave:" + level, C.wave[level]);
    let cat = null, turn = 0, picks = [null, null], sel = new Set(), phase = "pick";

    function newRound() {
      cat = catDeck.draw();
      turn = 0; picks = [null, null]; sel = new Set(); phase = "pick";
      render();
    }

    function commit() {
      picks[turn] = cat.options.filter((o) => sel.has(o));
      sel = new Set();
      if (turn === 0) {
        turn = 1;
        render();
        handoff(p(1), "الشاشة اللي جاية ليك انت بس", () => render());
      } else {
        phase = "result";
        render();
      }
    }

    function render() {
      if (phase === "result") return renderResult();

      root.innerHTML = `
        <div class="card">
          <div class="turn-line">دور ${esc(p(turn))}</div>
          <div class="prompt">${esc(cat.prompt)}</div>
          <p class="muted" style="margin-bottom:14px">اختار من ١ لـ ٣ حاجات، ومحدش هيشوف اختيارك.</p>
          <div class="options" id="opts">
            ${cat.options
              .map(
                (o, i) =>
                  `<button class="option" data-i="${i}" aria-pressed="false">
                     <span class="tick">✓</span><span>${esc(o)}</span>
                   </button>`
              )
              .join("")}
          </div>
        </div>
        <button class="btn primary" id="commit" disabled>خلاص اخترت</button>
      `;

      $$("#opts .option").forEach((btn) =>
        btn.addEventListener("click", () => {
          const txt = cat.options[+btn.dataset.i];
          if (sel.has(txt)) sel.delete(txt);
          else {
            if (sel.size >= 3) return toast("٣ اختيارات كفاية");
            sel.add(txt);
          }
          btn.classList.toggle("on", sel.has(txt));
          btn.setAttribute("aria-pressed", sel.has(txt));
          $("#commit").disabled = sel.size === 0;
        })
      );

      $("#commit").addEventListener("click", commit);
    }

    function renderResult() {
      const a = picks[0] || [];
      const b = picks[1] || [];
      const both = a.filter((x) => b.includes(x));
      root.innerHTML = `
        <div class="card">
          <div class="result-head">
            <span aria-hidden="true">${both.length ? "✨" : "🌫️"}</span>
            ${both.length ? "اتفقوا على" : "مفيش حاجة مشتركة المرة دي"}
          </div>
          ${
            both.length
              ? `<div class="match-list">${both
                  .map((m) => `<div class="match"><span aria-hidden="true">✓</span><span>${esc(m)}</span></div>`)
                  .join("")}</div>
                 <p class="muted">ده اللي هتعملوه الليلة. اتفقوا عليه وخلاص 😉</p>`
              : `<p class="muted">مفيش حاجة انتوا الاتنين اخترتوها. عادي جدًا — جرّبوا فئة تانية،
                 واللعبة مش هتقول حد اختار إيه.</p>`
          }
        </div>
        <button class="btn primary" id="again">فئة تانية</button>
        <button class="btn ghost" id="home">رجوع للألعاب</button>
      `;
      $("#again").addEventListener("click", newRound);
      $("#home").addEventListener("click", () => goHome());
    }

    return { mount: newRound, restart: newRound, unmount() {} };
  }

  /* ===== ٢) مفاجأة النهاردة ===== */
  function surpriseEngine(root, level) {
    const cards = deck("surprise:" + level, C.surprise[level]);
    let turn = 0, dealt = [], revealed = null, swapped = false;

    function deal() {
      dealt = [cards.draw(), cards.draw(), cards.draw()];
      revealed = null;
      swapped = false;
      render();
    }

    function nextTurn() {
      turn = 1 - turn;
      deal();
    }

    function render() {
      if (revealed) {
        root.innerHTML = `
          <div class="card teal">
            <div class="muted" style="margin-bottom:6px">دور ${esc(p(turn))} · الكارت اللي طلع</div>
            <div class="prompt" style="color:#fff;margin-bottom:6px">${esc(revealed)}</div>
            <p style="color:rgba(255,255,255,.8);font-size:14px">ده اللي هتعمله لـ ${esc(other(turn))} الليلة.</p>
          </div>
          <div class="btn-row">
            <button class="btn primary" id="done">تمام، عملتها</button>
            <button class="btn ghost" id="swap" ${swapped ? "disabled" : ""}>بدّل الكارت</button>
          </div>
          <p class="muted center" style="font-size:13px">لو الكارت مش مرتاحين له، بدّلوه من غير كلام كتير.</p>
        `;
        $("#done").addEventListener("click", nextTurn);
        $("#swap").addEventListener("click", () => {
          revealed = cards.draw();
          swapped = true;
          render();
        });
        return;
      }

      root.innerHTML = `
        <div class="card">
          <div class="turn-line">دور ${esc(p(turn))}</div>
          <div class="prompt">اختار كارت لـ ${esc(other(turn))} من غير ما تشوف</div>
          <p class="muted" style="margin-bottom:16px">التلاتة مقفولين. اختار واحد وهيتكشف في ساعتها.</p>
          <div class="deal" id="deal">
            ${dealt.map((_, i) => `<button data-i="${i}" aria-label="كارت ${i + 1}">🎴</button>`).join("")}
          </div>
        </div>
      `;
      $$("#deal button").forEach((b) =>
        b.addEventListener("click", () => {
          revealed = dealt[+b.dataset.i];
          render();
        })
      );
    }

    return { mount: deal, restart: deal, unmount() {} };
  }

  /* ===== ٣) جولة في البيت ===== */
  function houseEngine(root, level) {
    const places = C.house.places;
    const ideasFor = (place) => deck("idea:" + level + ":" + place.id, place.ideas[level]);
    let phase = "pick", turn = 0, picks = [null, null], sel = null;

    function newRound() {
      phase = "pick"; turn = 0; picks = [null, null]; sel = null;
      render();
    }

    function commit() {
      if (!sel) return toast("اختار مكان الأول");
      picks[turn] = sel;
      sel = null;
      if (turn === 0) {
        turn = 1;
        render();
        handoff(p(1), "متقولّوش لبعض اختاروا إيه", () => render());
      } else {
        phase = "result";
        render();
      }
    }

    function render() {
      if (phase === "result") return renderResult();
      root.innerHTML = `
        <div class="card">
          <div class="turn-line">دور ${esc(p(turn))}</div>
          <div class="prompt">اختار مكان في البيت، سرًا</div>
          <div class="places" id="places">
            ${places
              .map(
                (pl) =>
                  `<button data-id="${pl.id}"><span class="e" aria-hidden="true">${pl.emoji}</span>${esc(pl.name)}</button>`
              )
              .join("")}
          </div>
        </div>
        <button class="btn primary" id="commit" disabled>تم</button>
      `;
      $$("#places button").forEach((b) =>
        b.addEventListener("click", () => {
          sel = places.find((x) => x.id === b.dataset.id);
          $$("#places button").forEach((x) => x.classList.toggle("on", x === b));
          $("#commit").disabled = false;
        })
      );
      $("#commit").addEventListener("click", commit);
    }

    function renderResult() {
      const a = picks[0], b = picks[1];
      const same = a.id === b.id;
      const ideaA = same ? a.same : ideasFor(a).draw();
      const ideaB = same ? null : ideasFor(b).draw();

      root.innerHTML = `
        ${
          same
            ? `<div class="card teal">
                 <div class="muted" style="margin-bottom:6px">الاتنين اختاروا نفس المكان</div>
                 <h3 style="color:#fff;margin-bottom:8px">${a.emoji} ${esc(a.name)}</h3>
                 <p style="color:#fff;font-size:17px;font-weight:600;line-height:1.7">${esc(ideaA)}</p>
               </div>`
            : `<div class="card">
                 <div class="result-head"><span aria-hidden="true">${a.emoji}</span>${esc(p(0))} اختار ${esc(a.name)}</div>
                 <p class="idea">${esc(ideaA)}</p>
               </div>
               <div class="card">
                 <div class="result-head"><span aria-hidden="true">${b.emoji}</span>${esc(p(1))} اختار ${esc(b.name)}</div>
                 <p class="idea">${esc(ideaB)}</p>
               </div>`
        }
        <button class="btn primary" id="again">جولة جديدة</button>
        <button class="btn ghost" id="home">رجوع للألعاب</button>
      `;
      $("#again").addEventListener("click", newRound);
      $("#home").addEventListener("click", () => goHome());
    }

    return { mount: newRound, restart: newRound, unmount() {} };
  }

  /* ===== ٤) رمية حظ ===== */
  function diceEngine(root, level) {
    const pools = C.dice[level];
    const actD = deck("dice:act:" + level, pools.act);
    const placeD = deck("dice:place:" + level, pools.place);
    const timeD = deck("dice:time:" + level, pools.time);

    let vals = [null, null, null];
    let rolling = false;

    const timer = createTimer(
      (sec) => {
        const node = $("#timer");
        if (node) {
          node.textContent = fmtTime(sec);
          node.classList.remove("small");
          node.classList.toggle("done", sec === 0 && !timer.running() && started);
        }
      },
      () => {
        paintDone();
        beep(3);
        vibrate([80, 60, 80]);
      }
    );
    let started = false;

    function paintDone() {
      const node = $("#timer");
      if (node) {
        node.textContent = "خلص الوقت ⏰";
        node.classList.add("done");
      }
      renderTimerActions();
    }

    function roll() {
      if (rolling) return;
      rolling = true;
      timer.stop();
      started = false;
      const spin = setInterval(() => {
        const v = [
          pools.act[Math.floor(Math.random() * pools.act.length)],
          pools.place[Math.floor(Math.random() * pools.place.length)],
          pools.time[Math.floor(Math.random() * pools.time.length)],
        ];
        paintDice(v);
        if (++n >= 8) {
          clearInterval(spin);
          vals = [actD.draw(), placeD.draw(), timeD.draw()];
          rolling = false;
          vibrate(30);
          render();
        }
      }, 70);
      let n = 0;
      $$(".die").forEach((d) => d.classList.add("rolling"));
    }

    function paintDice(v) {
      const set = (id, val) => {
        const node = $("#" + id + " .value");
        if (node) node.textContent = val ? val.label || val : "؟";
      };
      set("die-act", v[0]);
      set("die-place", v[1]);
      set("die-time", v[2]);
    }

    function renderTimerActions() {
      const box = $("#timer-actions");
      if (!box) return;
      if (timer.running()) {
        box.innerHTML = `<button class="btn ghost" id="stop">وقّف التايمر</button>`;
        $("#stop").addEventListener("click", () => {
          timer.stop();
          renderTimerActions();
        });
      } else {
        box.innerHTML = `<button class="btn primary" id="start" ${vals[2] ? "" : "disabled"}>ابدأ التايمر</button>`;
        $("#start").addEventListener("click", () => {
          started = true;
          const node = $("#timer");
          if (node) node.classList.remove("done");
          timer.start(vals[2] ? vals[2].sec : 0);
          renderTimerActions();
        });
      }
    }

    function render() {
      root.innerHTML = `
        <div class="card">
          <div class="dice">
            <div class="die" id="die-act"><span class="label">تعملوا</span><span class="value">${vals[0] ? esc(vals[0]) : "؟"}</span></div>
            <div class="die" id="die-place"><span class="label">فين</span><span class="value">${vals[1] ? esc(vals[1]) : "؟"}</span></div>
            <div class="die" id="die-time"><span class="label">قد إيه</span><span class="value">${vals[2] ? esc(vals[2].label) : "؟"}</span></div>
          </div>
        </div>
        <div class="card timer-box">
          <div class="timer small" id="timer">${vals[2] ? esc(vals[2].sec ? vals[2].label : "مفتوح") : "—"}</div>
          <div class="muted" style="margin:6px 0 14px">التايمر بيبدأ لما تضغطوا</div>
          <div id="timer-actions"></div>
        </div>
        <button class="btn ${vals[0] ? "ghost" : "primary"}" id="roll">${vals[0] ? "ارمِ تاني" : "ارمِ الزهر"}</button>
      `;
      $("#roll").addEventListener("click", roll);
      renderTimerActions();
    }

    function reset() {
      timer.stop();
      started = false;
      vals = [null, null, null];
      render();
    }

    return {
      mount: render,
      restart: reset,
      unmount() {
        timer.stop();
      },
    };
  }

  /* ===== ٥) تعرفني؟ ===== */
  function knowmeEngine(root, level) {
    const qDeck = deck("know:" + level, C.knowme[level]);
    const rewardDeck = deck("know:r:" + level, C.knowme.reward[level]);
    const forfeitDeck = deck("know:f:" + level, C.knowme.forfeit[level]);

    let turn = 0, q = null, answer = null, picked = null, phase = "answer", result = null;

    function newQuestion() {
      q = qDeck.draw();
      answer = null; picked = null; phase = "answer"; result = null;
      render();
    }

    function render() {
      if (phase === "answer") {
        root.innerHTML = `
          <div class="card">
            <div class="turn-line">سؤال لـ ${esc(p(turn))} · ${esc(other(turn))} مش هيشوف</div>
            <div class="prompt">${esc(q.q)}</div>
            <div class="options" id="opts">
              ${q.o
                .map(
                  (o, i) =>
                    `<button class="option" data-i="${i}"><span class="tick">✓</span><span>${esc(o)}</span></button>`
                )
                .join("")}
            </div>
          </div>
          <button class="btn primary" id="commit" disabled>خلصت إجابتي</button>
          <p class="muted center" style="font-size:13px">إجابتك هتتخفي، وبعدها الموبايل يتسلّم.</p>
        `;
        $$("#opts .option").forEach((b) =>
          b.addEventListener("click", () => {
            answer = q.o[+b.dataset.i];
            $$("#opts .option").forEach((x) => x.classList.toggle("on", x === b));
            $("#commit").disabled = false;
          })
        );
        $("#commit").addEventListener("click", () => {
          phase = "guess";
          render();
          handoff(other(turn), "خمّن " + p(turn) + " اختار إيه", () => render());
        });
        return;
      }

      if (phase === "guess") {
        root.innerHTML = `
          <div class="card">
            <div class="turn-line">دور ${esc(other(turn))} · خمّن</div>
            <div class="prompt">${esc(p(turn))} اختار إيه في: ${esc(q.q)}</div>
            <div class="options" id="opts">
              ${q.o
                .map(
                  (o, i) =>
                    `<button class="option" data-i="${i}"><span class="tick">؟</span><span>${esc(o)}</span></button>`
                )
                .join("")}
            </div>
          </div>
        `;
        $$("#opts .option").forEach((b) =>
          b.addEventListener("click", () => {
            picked = q.o[+b.dataset.i];
            result = picked === answer;
            phase = "result";
            render();
          })
        );
        return;
      }

      const bonus = result ? rewardDeck.draw() : forfeitDeck.draw();
      root.innerHTML = `
        <div class="card">
          <div class="result-head">
            <span aria-hidden="true">${result ? "🎯" : "😅"}</span>
            ${result ? "الإجابة مطابقة" : "الإجابة غلط"}
            <span class="badge ${result ? "ok" : "bad"}">${result ? "مكافأة" : "حكم"}</span>
          </div>
          <p class="muted">${esc(p(turn))} اختار: <strong>${esc(answer)}</strong></p>
          ${result ? "" : `<p class="muted">و${esc(other(turn))} خمّن: ${esc(picked)}</p>`}
          <div class="match-list"><div class="match"><span aria-hidden="true">${result ? "🎁" : "⚖️"}</span><span>${esc(bonus)}</span></div></div>
        </div>
        <button class="btn primary" id="next">الدور على ${esc(other(turn))}</button>
        <button class="btn ghost" id="home">رجوع للألعاب</button>
      `;
      $("#next").addEventListener("click", () => {
        turn = 1 - turn;
        newQuestion();
      });
      $("#home").addEventListener("click", () => goHome());
    }

    return { mount: newQuestion, restart: newQuestion, unmount() {} };
  }

  /* ===== ٦) صراحة ولا تحدّي ===== */
  function truthdareEngine(root, level) {
    const cardDeck = deck("td:" + level, C.truthdare[level]);
    const penDeck = deck("td:p:" + level, C.truthdare.penalty[level]);

    let turn = 0, card = null, choice = null, pens = null, chosenPen = null, phase = "choose";

    function newCard() {
      card = cardDeck.draw();
      choice = null; pens = null; chosenPen = null; phase = "choose";
      render();
    }

    function nextTurn() {
      turn = 1 - turn;
      newCard();
    }

    function render() {
      if (phase === "choose") {
        root.innerHTML = `
          <div class="card">
            <div class="turn-line">دور ${esc(p(turn))}</div>
            <div class="prompt">هتختار إيه؟</div>
            <p class="muted" style="margin-bottom:16px">يا تجاوب بصراحة، يا تنفّذ التحدّي. اللي يهرب، ${esc(other(turn))} بيختارله عقاب.</p>
            <div class="btn-row">
              <button class="btn primary" id="t">صراحة</button>
              <button class="btn" id="d">تحدّي</button>
            </div>
          </div>
        `;
        $("#t").addEventListener("click", () => { choice = "t"; phase = "do"; render(); });
        $("#d").addEventListener("click", () => { choice = "d"; phase = "do"; render(); });
        return;
      }

      if (phase === "do") {
        root.innerHTML = `
          <div class="card teal">
            <div class="muted" style="margin-bottom:6px">${choice === "t" ? "الصراحة" : "التحدّي"} · ${esc(p(turn))}</div>
            <div class="prompt" style="color:#fff">${esc(choice === "t" ? card.t : card.d)}</div>
          </div>
          <div class="btn-row">
            <button class="btn primary" id="done">عملتها</button>
            <button class="btn ghost" id="escape">مش هعمل</button>
          </div>
        `;
        $("#done").addEventListener("click", nextTurn);
        $("#escape").addEventListener("click", () => {
          pens = penDeck.drawMany(3);
          chosenPen = null;
          phase = "penalty";
          render();
        });
        return;
      }

      if (phase === "penalty") {
        root.innerHTML = `
          <div class="card">
            <div class="turn-line">عقاب</div>
            <div class="prompt">${esc(other(turn))}، اختار عقاب لـ ${esc(p(turn))}</div>
            <div class="options" id="opts">
              ${pens
                .map(
                  (x, i) =>
                    `<button class="option" data-i="${i}"><span class="tick">⚖️</span><span>${esc(x)}</span></button>`
                )
                .join("")}
            </div>
          </div>
        `;
        $$("#opts .option").forEach((b) =>
          b.addEventListener("click", () => {
            chosenPen = pens[+b.dataset.i];
            phase = "penalty-done";
            render();
          })
        );
        return;
      }

      root.innerHTML = `
        <div class="card">
          <div class="result-head"><span aria-hidden="true">⚖️</span>العقاب</div>
          <div class="match-list"><div class="match"><span aria-hidden="true">→</span><span>${esc(chosenPen)}</span></div></div>
          <p class="muted">${esc(p(turn))}، ده العقاب. من غير جدال 😄</p>
        </div>
        <button class="btn primary" id="next">الدور على ${esc(other(turn))}</button>
      `;
      $("#next").addEventListener("click", nextTurn);
    }

    return { mount: newCard, restart: newCard, unmount() {} };
  }

  /* ===== محرّك مشترك: تصويت سرّي بين اللاعبين (مين أكتر واحد / ده ولا ده) ===== */
  function voteEngine(root, level, cfg) {
    const itemDeck = deck(cfg.key + ":" + level, cfg.items[level]);
    let item = null, turn = 0, votes = [null, null], phase = "vote", agree = 0, rounds = 0;

    function newRound() {
      item = itemDeck.draw();
      turn = 0; votes = [null, null]; phase = "vote";
      render();
    }

    function vote(i) {
      votes[turn] = i;
      if (turn === 0) {
        turn = 1;
        render();
        handoff(p(1), "اختار سرًا، ومحدش هيشوف", () => render());
      } else {
        rounds++;
        if (votes[0] === votes[1]) agree++;
        phase = "result";
        render();
      }
    }

    function render() {
      if (phase === "result") return renderResult();
      const labels = cfg.options(item);
      root.innerHTML = `
        <div class="card">
          <div class="turn-line">دور ${esc(p(turn))}</div>
          <div class="prompt">${esc(cfg.prompt(item))}</div>
          <div class="options" id="opts">
            ${labels
              .map((l, i) => `<button class="option" data-i="${i}"><span class="tick">✓</span><span>${esc(l)}</span></button>`)
              .join("")}
          </div>
        </div>
        <p class="muted center" style="font-size:13px">اختيارك مش هيظهر لشريكك قبل ما يختار هو كمان.</p>
      `;
      $$("#opts .option").forEach((b) =>
        b.addEventListener("click", () => vote(+b.dataset.i))
      );
    }

    function renderResult() {
      const labels = cfg.options(item);
      const same = votes[0] === votes[1];
      root.innerHTML = `
        <div class="card">
          <div class="result-head">
            <span aria-hidden="true">${same ? "🤝" : "🙃"}</span>
            ${same ? "نفس الاختيار" : "اختلفتوا"}
            <span class="badge ${same ? "ok" : "hot"}">اتفقوا ${agree} من ${rounds}</span>
          </div>
          <p class="muted" style="margin-bottom:10px">${esc(cfg.prompt(item))}</p>
          <div class="match-list">
            <div class="match"><span aria-hidden="true">${same ? "✓" : "•"}</span><span>${esc(p(0))}: ${esc(labels[votes[0]])}</span></div>
            <div class="match"><span aria-hidden="true">${same ? "✓" : "•"}</span><span>${esc(p(1))}: ${esc(labels[votes[1]])}</span></div>
          </div>
          ${same ? `<p class="muted">اتفقتوا ${agree} من ${rounds}. كملوا وشوفوا هتفضلوا متفقين لحد فين.</p>` : `<p class="muted">اختلفتوا — وده الجزء الحلو. قولوا لبعض ليه.</p>`}
        </div>
        <button class="btn primary" id="again">${cfg.nextLabel}</button>
        <button class="btn ghost" id="home">رجوع للألعاب</button>
      `;
      $("#again").addEventListener("click", newRound);
      $("#home").addEventListener("click", () => goHome());
    }

    return { mount: newRound, restart: newRound, unmount() {} };
  }

  function mostlikelyEngine(root, level) {
    return voteEngine(root, level, {
      key: "ml",
      items: C.mostlikely,
      prompt: (q) => q,
      options: () => [p(0), p(1)],
      nextLabel: "سؤال تاني",
    });
  }

  function thisorthatEngine(root, level) {
    return voteEngine(root, level, {
      key: "tot",
      items: C.thisorthat,
      prompt: () => "اختاروا واحد",
      options: (pair) => [pair[0], pair[1]],
      nextLabel: "زوج تاني",
    });
  }

  /* ===== محرّك مشترك: خمّن الكلمة (وصف أو تمثيل) ===== */
  function guessEngine(root, level, cfg) {
    const words = deck(cfg.key + ":" + level, cfg.words[level]);
    let turn = 0, word = null, phase = "ready", score = [null, null], count = 0;

    const timer = createTimer(
      (sec) => {
        const node = $("#timer");
        if (node) node.textContent = fmtTime(sec);
      },
      () => {
        beep(3);
        vibrate([80, 60, 80]);
        score[turn] = count;
        phase = "score";
        render();
      }
    );

    function ready() {
      count = 0;
      phase = "ready";
      render();
    }

    function start() {
      count = 0;
      word = words.draw();
      phase = "play";
      render();
      timer.start(cfg.seconds || 60);
    }

    function nextWord() {
      word = words.draw();
      render();
    }

    function render() {
      if (phase === "ready") {
        root.innerHTML = `
          <div class="card">
            <div class="turn-line">دور ${esc(p(turn))}</div>
            <div class="prompt">${esc(cfg.readyTitle)}</div>
            <p class="muted">${esc(cfg.note)}</p>
            <p class="muted" style="margin-top:10px">معاك ${cfg.seconds || 60} ثانية. ${esc(cfg.hideNote)}.</p>
          </div>
          <button class="btn primary" id="go">${esc(cfg.startLabel)}</button>
        `;
        $("#go").addEventListener("click", start);
        return;
      }

      if (phase === "play") {
        root.innerHTML = `
          <div class="card teal">
            <div class="muted" style="margin-bottom:4px">${esc(cfg.role(p(turn), other(turn)))}</div>
            <div class="timer" id="timer" style="color:#fff;font-size:38px">${fmtTime(cfg.seconds || 60)}</div>
            <div class="prompt" style="color:#fff;font-size:30px;text-align:center;margin:14px 0 4px">${esc(word)}</div>
            <p style="color:rgba(255,255,255,.8);font-size:13px;text-align:center">${esc(cfg.wordNote)}</p>
          </div>
          <div class="btn-row">
            <button class="btn primary" id="ok">${esc(cfg.okLabel)}</button>
            <button class="btn ghost" id="skip">عدّينا</button>
          </div>
          <p class="muted center" style="font-size:13px">صح لحد دلوقتي: ${count}</p>
        `;
        $("#ok").addEventListener("click", () => {
          count++;
          nextWord();
        });
        $("#skip").addEventListener("click", nextWord);
        return;
      }

      const bothDone = score[0] !== null && score[1] !== null;
      root.innerHTML = `
        <div class="card">
          <div class="result-head"><span aria-hidden="true">⏱️</span>خلص الوقت</div>
          <p class="muted">${esc(p(turn))} وصّل ${count} كلمة في ${cfg.seconds || 60} ثانية.</p>
          ${
            bothDone
              ? `<div class="match-list">
                   <div class="match"><span aria-hidden="true">•</span><span>${esc(p(0))}: ${score[0]}</span></div>
                   <div class="match"><span aria-hidden="true">•</span><span>${esc(p(1))}: ${score[1]}</span></div>
                 </div>
                 <p class="muted">${score[0] === score[1] ? "تعادل! يبقى جولة فاصلة 😄" : "الفايز ياخد مكافأة يختارها بنفسه."}</p>`
              : `<p class="muted">دلوقتي الدور على ${esc(other(turn))}.</p>`
          }
        </div>
        ${
          bothDone
            ? `<button class="btn primary" id="again">جولة جديدة</button>`
            : `<button class="btn primary" id="swap">الدور على ${esc(other(turn))}</button>`
        }
        <button class="btn ghost" id="home">رجوع للألعاب</button>
      `;
      const again = $("#again"), swap = $("#swap");
      if (again)
        again.addEventListener("click", () => {
          score = [null, null];
          turn = 0;
          ready();
        });
      if (swap)
        swap.addEventListener("click", () => {
          turn = 1 - turn;
          ready();
        });
      $("#home").addEventListener("click", () => goHome());
    }

    return {
      mount: ready,
      restart: () => {
        timer.stop();
        score = [null, null];
        turn = 0;
        ready();
      },
      unmount() {
        timer.stop();
      },
    };
  }

  /* ===== ٩) قولها من غير ما تقولها ===== */
  function describeEngine(root, level) {
    return guessEngine(root, level, {
      key: "desc",
      words: C.describe,
      seconds: 60,
      readyTitle: "اوصف الكلمة من غير ما تنطقها",
      note: "الكلمة هتظهر على الشاشة. اوصفها بأي كلام، بس ممنوع تنطق الكلمة نفسها أو حروفها.",
      hideNote: "خلي الشاشة قصادك انت بس",
      startLabel: "يلا نبدأ",
      role: (a, b) => a + " بيوصف · " + b + " يخمّن",
      wordNote: "الكلمة اللي عليك توصلها من غير ما تقولها",
      okLabel: "صح ✓",
    });
  }

  /* ===== ١٠) كمّل الحكاية ===== */
  function storyEngine(root, level) {
    const openD = deck("story:o:" + level, C.story[level].openings);
    const twistD = deck("story:t:" + level, C.story[level].twists);
    let opening = null, twists = [];

    function newStory() {
      opening = openD.draw();
      twists = [];
      render();
    }

    function addTwist() {
      twists.push(twistD.draw());
      render();
    }

    function render() {
      root.innerHTML = `
        <div class="card">
          <div class="muted" style="margin-bottom:6px">البداية</div>
          <div class="prompt">${esc(opening)}</div>
          <p class="muted">كل واحد يزوّد جملة واحدة، بالدور. خلّوا الحكاية تكبر.</p>
        </div>
        ${twists
          .map(
            (t, i) => `
          <div class="card">
            <div class="muted" style="margin-bottom:6px">مفاجأة ${i + 1} · دور ${esc(p(i % 2))}</div>
            <p class="idea">${esc(t)}</p>
          </div>`
          )
          .join("")}
        <div class="btn-row">
          <button class="btn primary" id="twist">زوّد مفاجأة</button>
          <button class="btn ghost" id="new">حكاية جديدة</button>
        </div>
        <button class="btn ghost" id="home">رجوع للألعاب</button>
      `;
      $("#twist").addEventListener("click", addTwist);
      $("#new").addEventListener("click", newStory);
      $("#home").addEventListener("click", () => goHome());
    }

    return { mount: newStory, restart: newStory, unmount() {} };
  }

  /* ===== ١١) ٢٠ سؤال ===== */
  function twentyEngine(root, level) {
    const words = deck("20:" + level, C.twenty[level]);
    let turn = 0, item = null, left = 20, phase = "secret";

    function newRound() {
      item = words.draw();
      left = 20;
      phase = "secret";
      render();
    }

    function render() {
      if (phase === "secret") {
        root.innerHTML = `
          <div class="card">
            <div class="turn-line">كلمة سرية</div>
            <div class="prompt">سلّم الموبايل لـ ${esc(p(turn))} بس</div>
            <p class="muted" style="margin-bottom:16px">هتظهر كلمة على الشاشة، وهو اللي هيجاوب على أسئلة ${esc(other(turn))} بـ «أيوه» أو «لأ».</p>
            <button class="btn primary" id="peek">أنا ${esc(p(turn))}، وريني الكلمة</button>
          </div>
        `;
        $("#peek").addEventListener("click", () => {
          phase = "show";
          render();
        });
        return;
      }

      if (phase === "show") {
        root.innerHTML = `
          <div class="card teal">
            <div class="muted" style="margin-bottom:6px">الكلمة · ${esc(item.c)}</div>
            <div class="prompt" style="color:#fff;font-size:32px;text-align:center">${esc(item.w)}</div>
            <p style="color:rgba(255,255,255,.8);font-size:13px;text-align:center">خد بالك، متخلّيش حد يبص</p>
          </div>
          <button class="btn primary" id="got">حفظتها، ابدأوا</button>
        `;
        $("#got").addEventListener("click", () => {
          phase = "ask";
          render();
          handoff(other(turn), "ابدأ تسأل " + p(turn) + " أسئلة إجابة أيوه/لأ", () => render());
        });
        return;
      }

      if (phase === "ask") {
        root.innerHTML = `
          <div class="card">
            <div class="turn-line">دور ${esc(other(turn))} · يسأل</div>
            <div class="prompt">فاضل ${left} سؤال</div>
            <p class="muted">اسأل أي سؤال إجابته أيوه أو لأ. ${esc(p(turn))} يجاوب بصوت عالي،
            وانتو الاتنين تحسبوا الأسئلة من هنا.</p>
          </div>
          <div class="btn-row">
            <button class="btn" id="yes">أيوه</button>
            <button class="btn" id="no">لأ</button>
          </div>
          <button class="btn primary" id="guess">عرفت! نكشف</button>
        `;
        const dec = () => {
          left--;
          if (left <= 0) {
            phase = "reveal";
          }
          render();
        };
        $("#yes").addEventListener("click", dec);
        $("#no").addEventListener("click", dec);
        $("#guess").addEventListener("click", () => {
          phase = "reveal";
          render();
        });
        return;
      }

      root.innerHTML = `
        <div class="card">
          <div class="result-head"><span aria-hidden="true">🔎</span>الكلمة كانت</div>
          <div class="prompt" style="text-align:center">${esc(item.w)}</div>
          <p class="muted center">${left <= 0 ? "خلصت الـ٢٠ سؤال." : "اتكشفت."}</p>
        </div>
        <button class="btn primary" id="next">الدور على ${esc(other(turn))}</button>
        <button class="btn ghost" id="home">رجوع للألعاب</button>
      `;
      $("#next").addEventListener("click", () => {
        turn = 1 - turn;
        newRound();
      });
      $("#home").addEventListener("click", () => goHome());
    }

    return { mount: newRound, restart: newRound, unmount() {} };
  }

  /* ===== ١٢) التحدّي الصامت ===== */
  function silentEngine(root, level) {
    const chDeck = deck("sil:" + level, C.silent[level]);
    let item = null, phase = "idle";

    const timer = createTimer(
      (sec) => {
        const node = $("#timer");
        if (node) node.textContent = fmtTime(sec);
      },
      () => {
        beep(3);
        vibrate([80, 60, 80]);
        phase = "done";
        render();
      }
    );

    function newChallenge() {
      timer.stop();
      item = chDeck.draw();
      phase = "idle";
      render();
    }

    function render() {
      if (phase === "done") {
        root.innerHTML = `
          <div class="card">
            <div class="result-head"><span aria-hidden="true">⏰</span>خلص الوقت</div>
            <p class="muted">${esc(item.text)}</p>
            <p class="idea" style="margin-top:8px">مين اللي كسب؟ الخسران عليه عقاب صغير يختاره الكسبان 😄</p>
          </div>
          <button class="btn primary" id="again">تحدّي تاني</button>
          <button class="btn ghost" id="home">رجوع للألعاب</button>
        `;
        $("#again").addEventListener("click", newChallenge);
        $("#home").addEventListener("click", () => goHome());
        return;
      }

      root.innerHTML = `
        <div class="card teal">
          <div class="muted" style="margin-bottom:6px">التحدّي · ${item.sec} ثانية</div>
          <div class="prompt" style="color:#fff">${esc(item.text)}</div>
        </div>
        <div class="card timer-box">
          <div class="timer" id="timer">${fmtTime(item.sec)}</div>
          <div class="muted" style="margin:6px 0 14px">التايمر هو الحكم</div>
          <div id="actions">
            ${
              timer.running()
                ? `<button class="btn ghost" id="stop">وقّف</button>`
                : `<button class="btn primary" id="start">ابدأ</button>`
            }
          </div>
        </div>
        <button class="btn ghost" id="new">تحدّي تاني</button>
      `;
      const st = $("#start"), sp = $("#stop");
      if (st)
        st.addEventListener("click", () => {
          timer.start(item.sec);
          render();
        });
      if (sp)
        sp.addEventListener("click", () => {
          timer.stop();
          render();
        });
      $("#new").addEventListener("click", newChallenge);
    }

    return {
      mount: newChallenge,
      restart: newChallenge,
      unmount() {
        timer.stop();
      },
    };
  }

  /* ===== ١٦) من غير كلام ===== */
  function charadesEngine(root, level) {
    return guessEngine(root, level, {
      key: "char",
      words: C.charades,
      seconds: 60,
      readyTitle: "مثّل الحركة من غير كلام",
      note: "الكلمة هتظهر على الشاشة وانت اللي هتمثلها. ممنوع أي كلام أو صوت — حركة بس.",
      hideNote: "خلّي الشاشة قصادك انت بس",
      startLabel: "يلا نمثّل",
      role: (a, b) => a + " بيمثل · " + b + " يخمّن",
      wordNote: "مثّلها من غير ما تنطق أي كلمة",
      okLabel: "عرفها ✓",
    });
  }

  /* ===== ١٥) خمّن بالإيموجي ===== */
  function emojiEngine(root, level) {
    const items = deck("emoji:" + level, C.emoji[level]);
    let item = null, shown = false;

    function next() {
      item = items.draw();
      shown = false;
      render();
    }

    function render() {
      root.innerHTML = `
        <div class="card">
          <div class="muted" style="margin-bottom:6px">إيه اللي الإيموجي بتقوله؟</div>
          <div class="emoji-big" aria-label="إيموجي">${esc(item.e)}</div>
          <p class="muted center" style="font-size:13px">خمّنوا مع بعض بصوت عالي، وبعدين شوفوا الحل.</p>
          ${
            shown
              ? `<div class="match-list" style="margin-top:12px"><div class="match"><span aria-hidden="true">✓</span><span>${esc(item.a)}</span></div></div>`
              : ""
          }
        </div>
        ${
          shown
            ? `<button class="btn primary" id="next">واحد تاني</button>`
            : `<button class="btn primary" id="show">شوف الحل</button>`
        }
        <button class="btn ghost" id="home">رجوع للألعاب</button>
      `;
      const show = $("#show"), nxt = $("#next");
      if (show)
        show.addEventListener("click", () => {
          shown = true;
          render();
        });
      if (nxt) nxt.addEventListener("click", next);
      $("#home").addEventListener("click", () => goHome());
    }

    return { mount: next, restart: next, unmount() {} };
  }

  /* ===== ١٨) اسم ٣ حاجات ===== */
  function name3Engine(root, level) {
    const cats = deck("n3:" + level, C.name3[level]);
    let cat = null, phase = "ready", wins = 0, losses = 0;

    const timer = createTimer(
      (sec) => {
        const node = $("#timer");
        if (node) node.textContent = fmtTime(sec);
      },
      () => {
        beep(3);
        vibrate([80, 60, 80]);
        losses++;
        phase = "result";
        render();
      }
    );

    function next() {
      timer.stop();
      cat = cats.draw();
      phase = "ready";
      render();
    }

    function finish(ok) {
      timer.stop();
      if (ok) wins++;
      else losses++;
      phase = "result";
      render();
    }

    function render() {
      if (phase === "ready") {
        root.innerHTML = `
          <div class="card">
            <div class="muted" style="margin-bottom:6px">١٥ ثانية بس</div>
            <div class="prompt">${esc(cat)}</div>
            <p class="muted">قول ٣ حاجات في الفئة دي قبل ما الوقت يخلص.</p>
          </div>
          <button class="btn primary" id="go">يلا</button>
        `;
        $("#go").addEventListener("click", () => {
          phase = "play";
          render();
          timer.start(15);
        });
        return;
      }

      if (phase === "play") {
        root.innerHTML = `
          <div class="card teal">
            <div class="timer" id="timer" style="color:#fff;font-size:42px">0:15</div>
            <div class="prompt" style="color:#fff;text-align:center">${esc(cat)}</div>
          </div>
          <div class="btn-row">
            <button class="btn primary" id="ok">قلت ٣ ✓</button>
            <button class="btn ghost" id="no">مش عارف</button>
          </div>
        `;
        $("#ok").addEventListener("click", () => finish(true));
        $("#no").addEventListener("click", () => finish(false));
        return;
      }

      root.innerHTML = `
        <div class="card">
          <div class="result-head">
            <span aria-hidden="true">${wins >= losses ? "👏" : "😅"}</span>
            خلصت الفئة
            <span class="badge ok">${wins} نجحت</span>
            <span class="badge bad">${losses} فشلت</span>
          </div>
          <p class="muted">الفئة كانت: ${esc(cat)}</p>
        </div>
        <button class="btn primary" id="again">فئة تانية</button>
        <button class="btn ghost" id="home">رجوع للألعاب</button>
      `;
      $("#again").addEventListener("click", next);
      $("#home").addEventListener("click", () => goHome());
    }

    return {
      mount: next,
      restart: () => {
        timer.stop();
        wins = 0;
        losses = 0;
        next();
      },
      unmount() {
        timer.stop();
      },
    };
  }

  /* ===== ١٧) ارسمها ===== */
  function drawEngine(root, level) {
    const words = deck("draw:" + level, C.draw[level]);
    const COLORS = ["#241c1a", "#c2553c", "#14453f", "#d9a24a"];
    let turn = 0, word = null, phase = "ready", score = [null, null], count = 0;

    const timer = createTimer(
      (sec) => {
        const node = $("#timer");
        if (node) node.textContent = fmtTime(sec);
      },
      () => {
        beep(3);
        vibrate([80, 60, 80]);
        score[turn] = count;
        phase = "score";
        render();
      }
    );

    function ready() {
      count = 0;
      phase = "ready";
      render();
    }

    function peek() {
      word = words.draw();
      phase = "peek";
      render();
    }

    function startDrawing() {
      phase = "draw";
      render();
      timer.start(60);
    }

    function nextWord() {
      timer.stop();
      phase = "peek";
      word = words.draw();
      render();
      timer.start(60);
    }

    /* الكانفس بيتظبط بعد كل رندر: مقاس فعلي × كثافة الشاشة.
       المقاس بيوصل بعد ما الشاشة تظهر، فبنستنى أول فريم بمقاس حقيقي. */
    function mountCanvas() {
      const cv = $("#pad");
      if (!cv) return;
      let ctx = null;
      let drawn = false;
      let stroke = COLORS[0];
      let width = 5;

      function sizeTo(rect) {
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        cv.width = Math.max(1, Math.round(rect.width * dpr));
        cv.height = Math.max(1, Math.round(rect.height * dpr));
        ctx = cv.getContext("2d");
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.scale(dpr, dpr);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = stroke;
        ctx.lineWidth = width;
      }

      whenSized(cv, sizeTo);
      if (window.ResizeObserver) {
        const ro = new ResizeObserver(() => {
          if (drawn) return; // بعد ما الرسم يبدأ منمسحش لوحته
          const r = cv.getBoundingClientRect();
          const dpr = Math.min(window.devicePixelRatio || 1, 3);
          if (r.width > 4 && Math.abs(r.width * dpr - cv.width) > 4) sizeTo(r);
        });
        ro.observe(cv);
      }

      let drawing = false;
      let last = null;

      const setColor = (c, w) => {
        stroke = c;
        width = w;
        if (ctx) {
          ctx.strokeStyle = c;
          ctx.lineWidth = w;
        }
      };
      setColor(COLORS[0], 5);

      const pos = (e) => {
        const r = cv.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
      };

      cv.addEventListener("pointerdown", (e) => {
        if (!ctx) return; // الكانفس لسه ماخدش مقاسه
        drawn = true;
        drawing = true;
        last = pos(e);
        try { cv.setPointerCapture(e.pointerId); } catch (err) {}
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(last.x + 0.1, last.y + 0.1);
        ctx.stroke();
      });
      cv.addEventListener("pointermove", (e) => {
        if (!drawing) return;
        const p2 = pos(e);
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        last = p2;
      });
      const stop = () => { drawing = false; };
      cv.addEventListener("pointerup", stop);
      cv.addEventListener("pointercancel", stop);
      cv.addEventListener("pointerleave", stop);

      $$("#pad-colors button").forEach((b) =>
        b.addEventListener("click", () => {
          const c = b.dataset.color;
          if (c === "eraser") setColor("#ffffff", 22);
          else setColor(c, 5);
          $$("#pad-colors button").forEach((x) => x.classList.toggle("on", x === b));
        })
      );
      const clear = $("#pad-clear");
      if (clear)
        clear.addEventListener("click", () => {
          if (ctx) ctx.clearRect(0, 0, cv.width, cv.height);
          drawn = false;
        });
    }

    function render() {
      if (phase === "ready") {
        root.innerHTML = `
          <div class="card">
            <div class="turn-line">دور ${esc(p(turn))}</div>
            <div class="prompt">ارسم الكلمة بإيدك</div>
            <p class="muted">هتشوف كلمة لوحدك، وبعدين ترسمها على الشاشة.
            ${esc(other(turn))} يخمّن من الرسم بس — ممنوع كلام.</p>
            <p class="muted" style="margin-top:10px">معاك ٦٠ ثانية.</p>
          </div>
          <button class="btn primary" id="go">وريني الكلمة</button>
        `;
        $("#go").addEventListener("click", peek);
        return;
      }

      if (phase === "peek") {
        root.innerHTML = `
          <div class="card teal">
            <div class="muted" style="margin-bottom:6px">الكلمة · ${esc(p(turn))} بس</div>
            <div class="prompt" style="color:#fff;font-size:30px;text-align:center">${esc(word)}</div>
            <p style="color:rgba(255,255,255,.8);font-size:13px;text-align:center">حفظتها؟ الشاشة هتفضى والتايمر هيبدأ</p>
          </div>
          <button class="btn primary" id="go">حفظتها، ابدأ</button>
        `;
        $("#go").addEventListener("click", startDrawing);
        return;
      }

      if (phase === "draw") {
        root.innerHTML = `
          <div class="card" style="padding:14px">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
              <span class="muted" style="font-size:13px">${esc(p(turn))} بيرسم · ${esc(other(turn))} يخمّن</span>
              <span class="timer" id="timer" style="font-size:22px">1:00</span>
            </div>
            <canvas id="pad" class="pad" aria-label="لوحة الرسم"></canvas>
            <div class="pad-tools">
              <div id="pad-colors">
                ${COLORS.map((c, i) => `<button data-color="${c}" class="${i === 0 ? "on" : ""}" style="background:${c}" aria-label="لون"></button>`).join("")}
                <button data-color="eraser" class="eraser" aria-label="ممحاة">ممحاة</button>
              </div>
              <button class="btn small ghost" id="pad-clear">مسح</button>
            </div>
          </div>
          <div class="btn-row">
            <button class="btn primary" id="ok">صح ✓</button>
            <button class="btn ghost" id="skip">عدّينا</button>
          </div>
          <p class="muted center" style="font-size:13px">صح لحد دلوقتي: ${count}</p>
        `;
        mountCanvas();
        $("#ok").addEventListener("click", () => {
          count++;
          nextWord();
        });
        $("#skip").addEventListener("click", nextWord);
        return;
      }

      const bothDone = score[0] !== null && score[1] !== null;
      root.innerHTML = `
        <div class="card">
          <div class="result-head"><span aria-hidden="true">🎨</span>خلص الوقت</div>
          <p class="muted">${esc(p(turn))} وصّل ${count} كلمة في ٦٠ ثانية.</p>
          ${
            bothDone
              ? `<div class="match-list">
                   <div class="match"><span aria-hidden="true">•</span><span>${esc(p(0))}: ${score[0]}</span></div>
                   <div class="match"><span aria-hidden="true">•</span><span>${esc(p(1))}: ${score[1]}</span></div>
                 </div>`
              : `<p class="muted">دلوقتي الدور على ${esc(other(turn))}.</p>`
          }
        </div>
        ${
          bothDone
            ? `<button class="btn primary" id="again">جولة جديدة</button>`
            : `<button class="btn primary" id="swap">الدور على ${esc(other(turn))}</button>`
        }
        <button class="btn ghost" id="home">رجوع للألعاب</button>
      `;
      const again = $("#again"), swap = $("#swap");
      if (again)
        again.addEventListener("click", () => {
          score = [null, null];
          turn = 0;
          ready();
        });
      if (swap)
        swap.addEventListener("click", () => {
          turn = 1 - turn;
          ready();
        });
      $("#home").addEventListener("click", () => goHome());
    }

    return {
      mount: ready,
      restart: () => {
        timer.stop();
        score = [null, null];
        turn = 0;
        ready();
      },
      unmount() {
        timer.stop();
      },
    };
  }

  /* ===== ١٣) لو خيروك ===== */
  function wouldyouratherEngine(root, level) {
    return voteEngine(root, level, {
      key: "wyr",
      items: C.wouldyourather,
      prompt: () => "لو خيروك؟",
      options: (pair) => [pair[0], pair[1]],
      nextLabel: "اختيار تاني",
    });
  }

  /* ===== ١٤) عمري ما… ===== */
  function neverhaveEngine(root, level) {
    return voteEngine(root, level, {
      key: "nh",
      items: C.neverhave,
      prompt: (line) => line,
      options: () => ["أيوه، عمري ما عملتها", "لأ، حصلت"],
      nextLabel: "جملة تانية",
    });
  }


  /* ===== ١٩) سلم وثعبان ===== */
  function boardEngine(root, level) {
    const B = C.board;
    const taskDeck = deck("board:" + level, B.deck[level]);
    const N = B.size;
    const ROWS = [
      [25, 26, 27, 28, 29, 30],
      [24, 23, 22, 21, 20, 19],
      [13, 14, 15, 16, 17, 18],
      [12, 11, 10, 9, 8, 7],
      [1, 2, 3, 4, 5, 6],
    ];
    let pos = [0, 0], turn = 0, phase = "roll", die = null, task = null, winner = null;

    function reset() {
      pos = [0, 0]; turn = 0; phase = "roll"; die = null; task = null; winner = null;
      render();
    }

    function roll() {
      if (phase !== "roll") return;
      die = 1 + Math.floor(Math.random() * 6);
      let target = pos[turn] + die;
      if (target > N) target = N - (target - N);
      if (B.ladders[target]) target = B.ladders[target];
      else if (B.snakes[target]) target = B.snakes[target];
      pos[turn] = target;
      vibrate(25);
      if (target === N) {
        winner = turn;
        phase = "win";
        render();
        return;
      }
      if (B.tasks.indexOf(target) !== -1) {
        task = taskDeck.draw();
        phase = "task";
      } else {
        turn = 1 - turn;
      }
      render();
    }

    function nextTurn() {
      task = null;
      phase = "roll";
      turn = 1 - turn;
      render();
    }

    function cellHtml(n) {
      const isL = !!B.ladders[n];
      const isS = !!B.snakes[n];
      const isT = B.tasks.indexOf(n) !== -1;
      const cls = isL ? "ladder" : isS ? "snake" : isT ? "task" : "";
      const ic = isL ? "🪜" : isS ? "🐍" : isT ? "🎯" : "";
      const toks = [0, 1].map((i) => (pos[i] === n ? '<span class="tok p' + (i + 1) + '"></span>' : "")).join("");
      return '<div class="cell ' + cls + '"><span class="ic">' + ic + "</span><span>" + n + '</span><div class="toks">' + toks + "</div></div>";
    }

    function render() {
      const counters = [0, 1]
        .map((i) => '<span class="badge ' + (turn === i && phase === "roll" ? "hot" : "") + '">' + esc(p(i)) + ": " + pos[i] + "</span>")
        .join(" ");

      root.innerHTML = `
        <div class="card">
          <div class="turn-line">${phase === "win" ? "خلصت" : "دور " + esc(p(turn))}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">${counters}</div>
          ${
            phase === "roll"
              ? `<p class="muted" style="margin-bottom:12px">ارمِ الزهر. لو وقفت على 🪜 اطلع، ولو على 🐍 انزل، ولو على 🎯 خد مهمة.</p>
                 <button class="btn primary" id="roll">${die ? "ارمِ تاني (طاحت " + die + ")" : "ارمِ الزهر"}</button>`
              : ""
          }
          ${
            phase === "task"
              ? `<div class="result-head"><span aria-hidden="true">🎯</span>مهمة</div>
                 <p class="idea">${esc(task)}</p>
                 <button class="btn primary" id="done" style="margin-top:14px">عملناها، الدور على ${esc(p(1 - turn))}</button>`
              : ""
          }
          ${
            phase === "win"
              ? `<div class="result-head"><span aria-hidden="true">🏆</span>${esc(p(winner))} كسب!</div>
                 <p class="muted">وصل ${N} الأول. الخسران عليه مهمة يختارها الكسبان 😄</p>
                 <button class="btn primary" id="again" style="margin-top:14px">جولة جديدة</button>`
              : ""
          }
        </div>
        <div class="card">
          <div class="board">${ROWS.map((row) => row.map(cellHtml).join("")).join("")}</div>
        </div>
        <button class="btn ghost" id="home">رجوع للألعاب</button>
      `;

      const r = $("#roll"), d = $("#done"), a = $("#again");
      if (r) r.addEventListener("click", roll);
      if (d) d.addEventListener("click", nextTurn);
      if (a) a.addEventListener("click", reset);
      $("#home").addEventListener("click", () => goHome());
    }

    return { mount: reset, restart: reset, unmount() {} };
  }

  /* ===== ٢٠) كاتش مي ===== */
  function chaseEngine(root, level) {
    const steps = C.chase.steps[level];
    const taskDeck = deck("chase:" + level, C.chase.deck[level]);
    let runner = 0, path = [], taps = [], phase = "hide", outcome = null, task = null;
    const CELLS = 16;
    const adj = (a, b) =>
      Math.abs(Math.floor(a / 4) - Math.floor(b / 4)) + Math.abs((a % 4) - (b % 4)) === 1;

    function reset() {
      path = []; taps = []; phase = "hide"; outcome = null; task = null;
      render();
    }

    function pick(i) {
      if (path.length === 0) {
        path.push(i);
      } else {
        const last = path[path.length - 1];
        if (!adj(last, i)) return toast("لازم خانة جنب اللي قبلها");
        if (path.indexOf(i) !== -1) return toast("الخانة دي مستخدمة");
        path.push(i);
      }
      render();
    }

    function startSeek() {
      if (path.length !== steps) return toast("لازم " + steps + " خطوات");
      phase = "seek";
      render();
      handoff(p(1 - runner), "امشي على مسار " + p(runner) + " من الذاكرة", () => render());
    }

    function tapSeek(i) {
      if (phase !== "seek") return;
      if (i === path[taps.length]) {
        taps.push(i);
        if (taps.length === steps) {
          outcome = "caught";
          task = taskDeck.draw();
          phase = "result";
          beep(2);
        }
      } else {
        outcome = "escaped";
        task = taskDeck.draw();
        phase = "result";
      }
      render();
    }

    function nextRound() {
      runner = 1 - runner;
      reset();
    }

    function render() {
      const grid = [];
      for (let i = 0; i < CELLS; i++) {
        let cls = "";
        let label = "";
        if (phase === "hide") {
          const at = path.indexOf(i);
          if (at !== -1) {
            cls = "on";
            label = String(at + 1);
          }
        } else if (phase === "seek") {
          const at = taps.indexOf(i);
          if (at !== -1) {
            cls = "hit";
            label = "✓";
          }
        } else if (phase === "result") {
          const at = path.indexOf(i);
          if (at !== -1) {
            cls = "hit";
            label = String(at + 1);
          }
          if (outcome === "escaped" && i === path[taps.length]) {
            cls = "miss";
            label = "!";
          }
        }
        grid.push('<button class="' + cls + '" data-i="' + i + '">' + label + "</button>");
      }

      root.innerHTML = `
        <div class="card">
          <div class="turn-line">${
            phase === "hide"
              ? "دور " + esc(p(runner)) + " · يخبّي المسار"
              : phase === "seek"
              ? "دور " + esc(p(1 - runner)) + " · يمشي وراه"
              : "النتيجة"
          }</div>
          <div class="prompt">${
            phase === "hide"
              ? "اختار مسار من " + steps + " خطوات"
              : phase === "seek"
              ? "امشي على مسار " + esc(p(runner)) + " من الذاكرة"
              : outcome === "caught"
              ? "مسكها! 🎉"
              : "هرب! 🏃"
          }</div>
          <p class="muted" style="margin-bottom:14px">${
            phase === "hide"
              ? "دوس على خانة، وبعدها كل خطوة لازم تكون في خانة جنبها. متخليش حد يبص."
              : phase === "seek"
              ? "لو غلطت في أي خطوة، المسار بيهرب. ركّز."
              : outcome === "caught"
              ? esc(p(1 - runner)) + " عرف يمشي وراه بالظبط."
              : esc(p(runner)) + " عرف يهرب لأن الخطوة كانت غلط."
          }</p>
          <div class="grid4" id="grid4">${grid.join("")}</div>
          ${phase === "hide" ? '<button class="btn primary" id="go" style="margin-top:14px" ' + (path.length === steps ? "" : "disabled") + ">خلصت، سلّم الموبايل</button>" : ""}
        </div>
        ${
          phase === "result"
            ? `<div class="card">
                 <div class="result-head"><span aria-hidden="true">${outcome === "caught" ? "🎁" : "😅"}</span>الكارت</div>
                 <p class="idea">${esc(task)}</p>
               </div>
               <button class="btn primary" id="next">الدور على ${esc(p(1 - runner))}</button>`
            : ""
        }
        <button class="btn ghost" id="home">رجوع للألعاب</button>
      `;

      $$("#grid4 button").forEach((b) =>
        b.addEventListener("click", () => {
          const i = +b.dataset.i;
          if (phase === "hide") pick(i);
          else if (phase === "seek") tapSeek(i);
        })
      );
      const go = $("#go"), nx = $("#next");
      if (go) go.addEventListener("click", startSeek);
      if (nx) nx.addEventListener("click", nextRound);
      $("#home").addEventListener("click", () => goHome());
    }

    return { mount: reset, restart: reset, unmount() {} };
  }

  /* ===== ٢١) خدش واكسب ===== */
  function scratchEngine(root, level) {
    const cards = deck("scratch:" + level, C.scratch[level]);
    let card = null, revealed = false;

    function next() {
      card = cards.draw();
      revealed = false;
      render();
    }

    function reveal() {
      if (revealed) return;
      revealed = true;
      const cv = $("#scratch-cv");
      if (cv) cv.style.transition = "opacity .35s ease";
      if (cv) cv.style.opacity = "0";
      beep(2);
      setTimeout(render, 320);
    }

    /* لوحة الفرك: تتغطى على الكارت، وتتشال بإيد اللاعب */
    function mountScratch() {
      const cv = $("#scratch-cv");
      const wrap = $("#scratch-wrap");
      if (!cv || !wrap) return;

      let ctx = null;
      let erased = false;

      /* التغطية بتترسم بمقاس فعلي × كثافة الشاشة */
      function paint(rect) {
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        cv.width = Math.max(1, Math.round(rect.width * dpr));
        cv.height = Math.max(1, Math.round(rect.height * dpr));
        ctx = cv.getContext("2d");
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.scale(dpr, dpr);

        const g = ctx.createLinearGradient(0, 0, rect.width, rect.height);
        g.addColorStop(0, "#d9c3a5");
        g.addColorStop(0.5, "#c9a97f");
        g.addColorStop(1, "#e3cfb4");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, rect.width, rect.height);
        ctx.fillStyle = "rgba(255,255,255,.8)";
        ctx.textAlign = "center";
        ctx.font = "bold 16px Cairo, sans-serif";
        ctx.fillText("افرك بإيدك", rect.width / 2, rect.height / 2 - 6);
        ctx.font = "13px Cairo, sans-serif";
        ctx.fillText("وشوف ورا الكارت إيه", rect.width / 2, rect.height / 2 + 18);
      }

      let erasing = false, moves = 0, checked = 0;
      const pos = (e) => {
        const r = cv.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
      };
      const erase = (p) => {
        if (!ctx) return;
        erased = true;
        ctx.globalCompositeOperation = "destination-out";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 28, 0, Math.PI * 2);
        ctx.fill();
      };
      const ratio = () => {
        if (!ctx) return 0;
        const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
        let clear = 0, total = 0;
        for (let i = 3; i < data.length; i += 4 * 16) {
          total++;
          if (data[i] < 100) clear++;
        }
        return total ? clear / total : 0;
      };

      cv.addEventListener("pointerdown", (e) => {
        erasing = true;
        try { cv.setPointerCapture(e.pointerId); } catch (x) {}
        erase(pos(e));
      });
      cv.addEventListener("pointermove", (e) => {
        if (!erasing) return;
        erase(pos(e));
        if (++moves % 10 === 0 && ++checked > 2 && ratio() > 0.42) reveal();
      });
      cv.addEventListener("pointerup", () => {
        erasing = false;
        if (ratio() > 0.3) reveal();
      });

      // المقاس بيوصل بعد ما الشاشة تظهر، فأول تغطية بتحصل وقتها
      whenSized(wrap, paint);
      if (window.ResizeObserver) {
        const ro = new ResizeObserver(() => {
          if (erased) return; // محدش يغطي تاني على حاجة اتفركت
          const r = wrap.getBoundingClientRect();
          const dpr = Math.min(window.devicePixelRatio || 1, 3);
          if (r.width > 4 && Math.abs(r.width * dpr - cv.width) > 4) paint(r);
        });
        ro.observe(wrap);
      }
    }

    function render() {
      const isPrize = card.kind === "prize";
      root.innerHTML = `
        <div class="card">
          <div class="muted" style="margin-bottom:10px">افرك الكارت بإيدك</div>
          <div class="scratch-wrap" id="scratch-wrap">
            <div class="scratch-under">
              <span class="badge ${isPrize ? "ok" : "hot"}">${isPrize ? "جايزة" : "مهمة"}</span>
              <div class="big">${esc(card.text)}</div>
            </div>
            ${revealed ? "" : '<canvas class="scratch-cv" id="scratch-cv"></canvas>'}
          </div>
        </div>
        ${revealed ? '<button class="btn primary" id="next">كارت تاني</button>' : '<p class="muted center" style="font-size:13px">لحد ما تفرك نص الكارت، الكارت مش هيتكشف</p>'}
        <button class="btn ghost" id="home">رجوع للألعاب</button>
      `;
      if (!revealed) mountScratch();
      const nx = $("#next");
      if (nx) nx.addEventListener("click", next);
      $("#home").addEventListener("click", () => goHome());
    }

    return { mount: next, restart: next, unmount() {} };
  }

  /* ===== ٢٢) كروت متدرجة ===== */
  function ladderEngine(root, level) {
    const steps = C.ladder[level];
    let i = 0, done = false;

    function reset() {
      i = 0;
      done = false;
      render();
    }

    function next() {
      if (i < steps.length - 1) {
        i++;
        render();
      } else {
        done = true;
        render();
      }
    }

    function render() {
      if (done) {
        root.innerHTML = `
          <div class="card">
            <div class="result-head"><span aria-hidden="true">🎉</span>خلصتوا السلم</div>
            <p class="muted">وصلتوا لآخر خطوة. الباقي بينكم.</p>
          </div>
          <button class="btn primary" id="again">من الأول</button>
          <button class="btn ghost" id="home">رجوع للألعاب</button>
        `;
        $("#again").addEventListener("click", reset);
        $("#home").addEventListener("click", () => goHome());
        return;
      }

      root.innerHTML = `
        <div class="card">
          <div class="muted" style="margin-bottom:6px">خطوة ${i + 1} من ${steps.length}</div>
          <div class="prompt">${esc(steps[i])}</div>
          ${
            i > 0
              ? `<div class="muted" style="margin:14px 0 6px">اللي عدّيتوا عليه</div>
          <div class="match-list">
            ${steps
              .slice(0, i)
              .map((s) => `<div class="match"><span aria-hidden="true">✓</span><span>${esc(s)}</span></div>`)
              .join("")}
          </div>`
              : ""
          }
        </div>
        <button class="btn primary" id="next">كمّل للخطوة اللي بعدها</button>
        <button class="btn ghost" id="stop">وقفنا هنا</button>
      `;
      $("#next").addEventListener("click", next);
      $("#stop").addEventListener("click", () => {
        done = true;
        render();
      });
    }

    return { mount: reset, restart: reset, unmount() {} };
  }

  /* ===== محرّك مشترك: كروت (بوس / حب / رغبة / أوضاع) ===== */
  function cardEngine(root, level, cfg) {
    const items = deck(cfg.key + ":" + level, cfg.items[level]);
    let item = null, n = 0;

    function next() {
      item = items.draw();
      n++;
      render();
    }

    function render() {
      root.innerHTML = `
        <div class="card">
          <div class="muted" style="margin-bottom:6px">${esc(cfg.label)} · كارت ${n}</div>
          <div class="prompt">${esc(item)}</div>
          ${cfg.note ? `<p class="muted">${esc(cfg.note)}</p>` : ""}
        </div>
        <div class="btn-row">
          <button class="btn primary" id="done">عملناها</button>
          <button class="btn ghost" id="next">كارت تاني</button>
        </div>
        <button class="btn ghost" id="home">رجوع للألعاب</button>
      `;
      $("#done").addEventListener("click", next);
      $("#next").addEventListener("click", next);
      $("#home").addEventListener("click", () => goHome());
    }

    return { mount: next, restart: next, unmount() {} };
  }

  /* ===== ٢٧) بوس وترقية ===== */
  function bousEngine(root, level) {
    const kisses = deck("bous:k:" + level, C.kiss[level]);
    const upgrades = deck("bous:u:" + level, C.bous.upgrade[level]);
    let turn = 0, count = [0, 0], phase = "roll", die = null, card = null;

    function reset() {
      turn = 0; count = [0, 0]; phase = "roll"; die = null; card = null;
      render();
    }

    function roll() {
      die = 1 + Math.floor(Math.random() * 6);
      turn = die % 2 === 1 ? 0 : 1; // فردي = اللاعب الأول، زوجي = التاني
      card = kisses.draw();
      phase = "card";
      vibrate(25);
      render();
    }

    function done() {
      count[turn]++;
      if (count[turn] >= 6) {
        card = upgrades.draw();
        phase = "upgrade";
      } else {
        phase = "roll";
      }
      render();
    }

    function upgradeDone() {
      count[turn] = 0;
      phase = "roll";
      card = null;
      render();
    }

    function render() {
      const counters = [0, 1]
        .map(
          (i) =>
            '<span class="badge ' + (turn === i && phase !== "roll" ? "hot" : "") + '">' +
            esc(p(i)) + ": " + count[i] + " / 6</span>"
        )
        .join(" ");

      root.innerHTML = `
        <div class="card">
          <div class="turn-line">${phase === "roll" ? "ملك وكتابة" : phase === "upgrade" ? "ترقية!" : "كارت بوس لـ " + esc(p(turn))}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">${counters}</div>
          ${
            phase === "roll"
              ? `<p class="muted" style="margin-bottom:12px">${esc(p(0))} فردي و${esc(p(1))} زوجي. ارمِ الزهر: اللي يطلع على نوعه هو اللي يكسب الكارت.</p>
                 <button class="btn primary" id="roll">${die ? "ارمِ تاني (طاحت " + die + ")" : "ارمِ الزهر"}</button>`
              : ""
          }
          ${
            phase === "card"
              ? `<div class="prompt">${esc(card)}</div>
                 <button class="btn primary" id="done" style="margin-top:12px">عملناها</button>`
              : ""
          }
          ${
            phase === "upgrade"
              ? `<div class="prompt">${esc(card)}</div>
                 <p class="muted">جمعت ٦ كروت بوس، فبقى لك كارت ترقية. بعد ما تعملوه، العداد يرجع صفر.</p>
                 <button class="btn primary" id="up" style="margin-top:12px">عملناها</button>`
              : ""
          }
        </div>
        <button class="btn ghost" id="home">رجوع للألعاب</button>
      `;
      const r = $("#roll"), d = $("#done"), u = $("#up");
      if (r) r.addEventListener("click", roll);
      if (d) d.addEventListener("click", done);
      if (u) u.addEventListener("click", upgradeDone);
      $("#home").addEventListener("click", () => goHome());
    }

    return { mount: reset, restart: reset, unmount() {} };
  }

  /* ===== ٢٨) شوق ولا شقاوة ===== */
  function longingEngine(root, level) {
    const cards = deck("longing:" + level, C.longing[level]);
    let item = null, choice = null;

    function next() {
      item = cards.draw();
      choice = null;
      render();
    }

    function render() {
      root.innerHTML = `
        <div class="card">
          <div class="muted" style="margin-bottom:10px">اختار انت</div>
          ${
            choice
              ? `<div class="prompt">${esc(choice === "s" ? item.s : item.m)}</div>
                 <p class="muted">${choice === "s" ? "الحنية" : "الشقاوة"} — اعملها وبعدين اسحب كارت تاني.</p>`
              : `<div class="btn-row" style="margin-top:6px">
                   <button class="btn primary" id="s">شوق 🌙</button>
                   <button class="btn" id="m">شقاوة 😈</button>
                 </div>
                 <p class="muted center" style="margin-top:14px;font-size:13px">مفيش اختيار غلط — اللي على مزاجك</p>`
          }
        </div>
        ${choice ? '<button class="btn primary" id="next">كارت تاني</button>' : ""}
        <button class="btn ghost" id="home">رجوع للألعاب</button>
      `;
      const s = $("#s"), m = $("#m"), nx = $("#next");
      if (s) s.addEventListener("click", () => { choice = "s"; render(); });
      if (m) m.addEventListener("click", () => { choice = "m"; render(); });
      if (nx) nx.addEventListener("click", next);
      $("#home").addEventListener("click", () => goHome());
    }

    return { mount: next, restart: next, unmount() {} };
  }

  /* ===== ٢٥) تحدّي وسؤال ===== */
  function duelEngine(root, level) {
    const cards = deck("duel:" + level, C.duel[level]);
    let turn = 0, item = null;

    function next() {
      item = cards.draw();
      render();
    }

    function render() {
      root.innerHTML = `
        <div class="card">
          <div class="turn-line">دور ${esc(p(turn))}</div>
          <div class="result-head"><span aria-hidden="true">💪</span>التحدّي</div>
          <p class="idea" style="margin-bottom:16px">${esc(item.c)}</p>
          <div class="result-head"><span aria-hidden="true">❓</span>السؤال</div>
          <p class="idea">${esc(item.q)}</p>
        </div>
        <button class="btn primary" id="next">خلصنا، الدور على ${esc(p(1 - turn))}</button>
        <button class="btn ghost" id="home">رجوع للألعاب</button>
      `;
      $("#next").addEventListener("click", () => {
        turn = 1 - turn;
        next();
      });
      $("#home").addEventListener("click", () => goHome());
    }

    return { mount: next, restart: next, unmount() {} };
  }

  const ENGINES = {
    wave: waveEngine,
    surprise: surpriseEngine,
    house: houseEngine,
    dice: diceEngine,
    knowme: knowmeEngine,
    truthdare: truthdareEngine,
    mostlikely: mostlikelyEngine,
    thisorthat: thisorthatEngine,
    wouldyourather: wouldyouratherEngine,
    neverhave: neverhaveEngine,
    emoji: emojiEngine,
    describe: describeEngine,
    charades: charadesEngine,
    draw: drawEngine,
    name3: name3Engine,
    board: boardEngine,
    chase: chaseEngine,
    story: storyEngine,
    twenty: twentyEngine,
    silent: silentEngine,
    scratch: scratchEngine,
    ladder: ladderEngine,
    kiss: (root, level) => cardEngine(root, level, { key: "kiss", items: C.kiss, label: "كارت بوس" }),
    love: (root, level) => cardEngine(root, level, { key: "love", items: C.lovedesire.love, label: "كارت حب" }),
    desire: (root, level) => cardEngine(root, level, { key: "desire", items: C.lovedesire.desire, label: "كارت رغبة" }),
    positions: (root, level) =>
      cardEngine(root, level, {
        key: "pos",
        items: C.positions,
        label: "وضع",
        note: "خدوا الوضع ده ٣٠ ثانية على الأقل قبل الكارت اللي بعده.",
      }),
    bous: bousEngine,
    longing: longingEngine,
    duel: duelEngine,
  };

  /* ---------------------------------------------------------------------------
     التنقل بين الشاشات والألعاب
     ------------------------------------------------------------------------ */
  const GROUP_LABELS = { "قرب": "ألعاب القرب", "كلام": "كلام واختيارات", "لعب": "ألعاب ومسابقات", "كروت": "كروت الليلة" };

  function renderHome() {
    $("#home-names").textContent = p(0) + " و" + p(1);
    const list = $("#game-list");
    let html = "";
    let lastGroup = null;
    C.games.forEach((g) => {
      if (g.group !== lastGroup) {
        lastGroup = g.group;
        html += `<div class="group-title" id="grp-${g.group}">${esc(GROUP_LABELS[g.group] || g.group)}</div>`;
      }
      html += `
        <button class="game-card" data-id="${g.id}">
          <span class="emoji" aria-hidden="true">${g.emoji}</span>
          <span class="txt">
            <strong>${esc(g.name)}</strong>
            <span>${esc(g.tagline)}</span>
          </span>
          <span class="go" aria-hidden="true">‹</span>
        </button>`;
    });
    list.innerHTML = html;
    $$(".game-card").forEach((b) => b.addEventListener("click", () => startGame(b.dataset.id, state.settings.level)));

    // شرائط سريعة تنقّل لبداية كل مجموعة
    const groups = [];
    C.games.forEach((g) => {
      if (groups.indexOf(g.group) === -1) groups.push(g.group);
    });
    $("#group-chips").innerHTML = groups
      .map((g) => `<button data-g="${g}">${esc(GROUP_LABELS[g] || g)}</button>`)
      .join("");
    $$("#group-chips button").forEach((b) =>
      b.addEventListener("click", () => {
        const el = document.getElementById("grp-" + b.dataset.g);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      })
    );
  }

  function startGame(id, level) {
    if (state.game && state.game.engine && state.game.engine.unmount) state.game.engine.unmount();
    const meta = C.games.find((g) => g.id === id);
    state.game = { id: id, level: level };
    $("#game-title").textContent = meta.name;
    renderLevelBar();
    const root = $("#game-body");
    root.innerHTML = "";
    const engine = ENGINES[id](root, level);
    state.game.engine = engine;
    // الشاشة الأول، وبعدين التركيب: محرّكات الكانفس بتقيس العنصر وقت الـmount
    showScreen("game");
    engine.mount();
  }

  function goHome() {
    if (state.game && state.game.engine && state.game.engine.unmount) state.game.engine.unmount();
    state.game = null;
    renderHome();
    showScreen("home");
  }

  $("#game-back").addEventListener("click", goHome);
  $("#game-new").addEventListener("click", () => {
    if (!state.game) return;
    state.game.engine.restart();
    toast("جولة جديدة");
  });

  /* ---------------------------------------------------------------------------
     الإعدادات
     ------------------------------------------------------------------------ */
  function openSheet() {
    $("#set-name-1").value = p(0);
    $("#set-name-2").value = p(1);
    $("#sheet").classList.add("on");
  }

  $("#open-settings").addEventListener("click", openSheet);
  $("#sheet-close").addEventListener("click", () => $("#sheet").classList.remove("on"));
  $("#sheet").addEventListener("click", (e) => {
    if (e.target.id === "sheet") $("#sheet").classList.remove("on");
  });

  $("#set-save").addEventListener("click", () => {
    const a = $("#set-name-1").value.trim();
    const b = $("#set-name-2").value.trim();
    state.settings.names = [a || "حبيبي", b || "حبيبتي"];
    saveSettings();
    renderHome();
    $("#sheet").classList.remove("on");
    toast("تم الحفظ");
  });

  $("#set-reset").addEventListener("click", () => {
    if (!window.confirm("هتمسح الأسماء وإعدادات السن من الموبايل. متأكد؟")) return;
    try {
      localStorage.removeItem(STORE_KEY);
    } catch (e) {}
    location.reload();
  });

  /* ---------------------------------------------------------------------------
     بوابة السن + الأسماء
     ------------------------------------------------------------------------ */
  const gateCb = $("#gate-cb");
  gateCb.addEventListener("change", () => {
    $("#gate-go").disabled = !gateCb.checked;
    $("#gate-check").classList.toggle("on", gateCb.checked);
  });

  $("#gate-go").addEventListener("click", () => {
    state.settings.gate = true;
    saveSettings();
    showScreen("setup");
    $("#name-1").value = p(0);
    $("#name-2").value = p(1);
  });

  $("#setup-go").addEventListener("click", () => {
    const a = $("#name-1").value.trim();
    const b = $("#name-2").value.trim();
    state.settings.names = [a || "حبيبي", b || "حبيبتي"];
    saveSettings();
    goHome();
  });

  $("#setup-skip").addEventListener("click", () => goHome());

  /* ---------------------------------------------------------------------------
     التثبيت (PWA)
     ------------------------------------------------------------------------ */
  function refreshInstallBar() {
    const bar = $("#install-bar");
    if (!bar) return;
    if (window.__STANDALONE__) {
      bar.hidden = true;
      return;
    }
    bar.hidden = !(state.installEvent && !state.settings.installDismissed);
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    state.installEvent = e;
    refreshInstallBar();
  });

  $("#install-yes").addEventListener("click", async () => {
    if (!state.installEvent) return;
    state.installEvent.prompt();
    try {
      await state.installEvent.userChoice;
    } catch (e) {}
    state.installEvent = null;
    refreshInstallBar();
  });

  $("#install-no").addEventListener("click", () => {
    state.settings.installDismissed = true;
    saveSettings();
    refreshInstallBar();
  });

  window.addEventListener("appinstalled", () => {
    state.installEvent = null;
    refreshInstallBar();
    toast("اتثبتت على شاشتك ✓");
  });

  /* ---------------------------------------------------------------------------
     التشغيل
     ------------------------------------------------------------------------ */
  function boot() {
    if (!state.settings.gate) {
      showScreen("gate");
    } else {
      renderHome();
      showScreen("home");
    }
    refreshInstallBar();

    if (!window.__STANDALONE__ && "serviceWorker" in navigator && location.protocol !== "file:") {
      // لو كان فيه نسخة قديمة شغالة، وأول ما الجديدة تاخد السيطرة نعمل reload مرة واحدة،
      // فالنسخة الجديدة تظهر على طول من غير ما حد يقفل التطبيق ويفتحه.
      let hadController = !!navigator.serviceWorker.controller;
      let reloaded = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (!hadController || reloaded) return;
        reloaded = true;
        location.reload();
      });
      window.addEventListener("load", () => {
        navigator.serviceWorker
          .register("sw.js", { updateViaCache: "none" })
          .then((reg) => {
            hadController = hadController || !!navigator.serviceWorker.controller;
            reg.update().catch(() => {});
          })
          .catch(() => {
            /* الأوفلاين مش هيشتغل، بس اللعبة شغالة */
          });
      });
    }
  }

  boot();
})();
