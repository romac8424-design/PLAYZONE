/* PLAYZONE Firebase bridge
   Load Firebase compat SDKs and this file AFTER the existing PLAYZONE script.
   This syncs client-side progress; it is not cheat-proof.
*/
(() => {
  "use strict";
  const firebaseConfig = {
    apiKey: "PASTE_YOUR_FIREBASE_API_KEY",
    authDomain: "playzone-eea50.firebaseapp.com",
    projectId: "playzone-eea50",
    storageBucket: "playzone-eea50.firebasestorage.app",
    messagingSenderId: "645191899622",
    appId: "1:645191899622:web:850a2f4eaf556989e81e27"
  };

  const $ = (id) => document.getElementById(id);
  const status = (message) => {
    const el = $("pzCloudStatus");
    if (el) el.textContent = message;
  };

  function addAuthPanel() {
    const toolbar = document.querySelector(".toolbar");
    if (!toolbar || $("pzAuthPanel")) return;
    const panel = document.createElement("section");
    panel.id = "pzAuthPanel";
    panel.className = "card";
    panel.style.margin = "16px 0";
    panel.innerHTML = `
      <h3 style="margin-top:0">☁️ Аккаунт PLAYZONE</h3>
      <p style="color:var(--muted);font-size:14px">Войди, чтобы синхронизировать игровой прогресс.</p>
      <div style="display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(180px,1fr))">
        <input id="pzEmail" type="email" autocomplete="email" placeholder="Электронная почта">
        <input id="pzPassword" type="password" autocomplete="current-password" placeholder="Пароль (от 6 символов)">
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
        <button class="primary" id="pzRegister">Создать аккаунт</button>
        <button id="pzLogin">Войти</button>
        <button id="pzLogout" style="display:none">Выйти</button>
      </div>
      <p id="pzCloudStatus" role="status" style="color:var(--green);font-size:13px;margin-bottom:0">Подключаем облако…</p>
    `;
    toolbar.insertAdjacentElement("afterend", panel);
  }

  function localProfile() {
    return {
      nickname: (localStorage.getItem("pznick") || "Игрок").slice(0, 18),
      xp: Math.max(0, Number(localStorage.getItem("pzxp") || 0)),
      wins: Math.max(0, Number(localStorage.getItem("pzwins") || 0)),
      best2048: Math.max(0, Number(localStorage.getItem("pzbest") || 0)),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
  }

  function updateAuthUI(user) {
    const loggedIn = !!user;
    if ($("pzRegister")) $("pzRegister").style.display = loggedIn ? "none" : "";
    if ($("pzLogin")) $("pzLogin").style.display = loggedIn ? "none" : "";
    if ($("pzLogout")) $("pzLogout").style.display = loggedIn ? "" : "none";
    if (user) status("Вход выполнен: " + user.email + ". Синхронизация включена.");
  }

  function install() {
    if (!window.firebase || !firebase.apps) {
      status("Не удалось загрузить Firebase SDK. Проверь подключение к интернету.");
      return;
    }
    if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
    const auth = firebase.auth();
    const db = firebase.firestore();
    let currentUser = null;
    let syncing = false;
    let syncQueued = false;

    async function syncProfile() {
      if (!currentUser || syncing) { syncQueued = true; return; }
      syncing = true;
      syncQueued = false;
      try {
        const data = localProfile();
        const userRef = db.collection("users").doc(currentUser.uid);
        const boardRef = db.collection("leaderboard").doc(currentUser.uid);
        await userRef.set({
          nickname: data.nickname,
          xp: data.xp,
          wins: data.wins,
          best2048: data.best2048,
          updatedAt: data.updatedAt
        }, { merge: true });
        await boardRef.set({
          nickname: data.nickname,
          xp: data.xp,
          wins: data.wins,
          best2048: data.best2048,
          updatedAt: data.updatedAt
        }, { merge: true });
        status("Прогресс сохранён в облаке ✓");
      } catch (e) {
        console.error("PLAYZONE cloud sync:", e);
        status("Ошибка синхронизации: " + (e.message || "проверь правила Firestore"));
      } finally {
        syncing = false;
        if (syncQueued) syncProfile();
      }
    }

    async function loadProfile(user) {
      try {
        const snap = await db.collection("users").doc(user.uid).get();
        if (snap.exists) {
          const cloud = snap.data() || {};
          // Keep the higher local/cloud totals so first login does not erase progress.
          const xp = Math.max(Number(localStorage.pzxp || 0), Number(cloud.xp || 0));
          const wins = Math.max(Number(localStorage.pzwins || 0), Number(cloud.wins || 0));
          const best = Math.max(Number(localStorage.pzbest || 0), Number(cloud.best2048 || 0));
          localStorage.pzxp = String(xp);
          localStorage.pzwins = String(wins);
          localStorage.pzbest = String(best);
          if (cloud.nickname && !localStorage.pznick) localStorage.pznick = String(cloud.nickname).slice(0,18);
          if (typeof window.refresh === "function") window.refresh();
        }
        await syncProfile();
      } catch (e) {
        console.error("PLAYZONE profile load:", e);
        status("Не удалось загрузить профиль: " + (e.message || "ошибка доступа"));
      }
    }

    $("pzRegister").addEventListener("click", async () => {
      const email = $("pzEmail").value.trim();
      const password = $("pzPassword").value;
      if (!email || password.length < 6) return status("Укажи почту и пароль минимум из 6 символов.");
      try {
        status("Создаём аккаунт…");
        await auth.createUserWithEmailAndPassword(email, password);
      } catch (e) { status(authError(e)); }
    });
    $("pzLogin").addEventListener("click", async () => {
      const email = $("pzEmail").value.trim();
      const password = $("pzPassword").value;
      if (!email || !password) return status("Введи почту и пароль.");
      try {
        status("Выполняем вход…");
        await auth.signInWithEmailAndPassword(email, password);
      } catch (e) { status(authError(e)); }
    });
    $("pzLogout").addEventListener("click", async () => {
      try { await auth.signOut(); status("Ты вышел из аккаунта."); }
      catch (e) { status(authError(e)); }
    });

    auth.onAuthStateChanged(async user => {
      currentUser = user;
      updateAuthUI(user);
      if (user) await loadProfile(user);
      else status("Гостевой режим: прогресс хранится только на этом устройстве.");
    });

    // Hook existing progress functions without changing the original games.
    if (typeof window.addXP === "function") {
      const originalAddXP = window.addXP;
      window.addXP = function(...args) {
        const result = originalAddXP.apply(this, args);
        syncProfile();
        return result;
      };
    }
    if (typeof window.saveNick === "function") {
      const originalSaveNick = window.saveNick;
      window.saveNick = function(...args) {
        const result = originalSaveNick.apply(this, args);
        syncProfile();
        return result;
      };
    }
    // Update the cloud best score when 2048 renders a new record.
    const tiles = $("tiles");
    if (tiles) new MutationObserver(() => {
      if (currentUser) syncProfile();
    }).observe(tiles, { childList: true });
  }

  function authError(e) {
    const messages = {
      "auth/email-already-in-use": "Эта почта уже зарегистрирована. Попробуй войти.",
      "auth/invalid-email": "Проверь адрес электронной почты.",
      "auth/weak-password": "Пароль должен содержать минимум 6 символов.",
      "auth/user-not-found": "Аккаунт не найден. Сначала зарегистрируйся.",
      "auth/wrong-password": "Неверная почта или пароль.",
      "auth/invalid-credential": "Неверная почта или пароль.",
      "auth/too-many-requests": "Слишком много попыток. Попробуй позже."
    };
    return messages[e.code] || ("Ошибка: " + (e.message || "не удалось выполнить действие"));
  }

  addAuthPanel();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", install, { once: true });
  } else install();
})();
