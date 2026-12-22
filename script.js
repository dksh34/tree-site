// melody tree — search, pick, customize, place, hang

import { checkQuery, checkItems, checkGift, clampPos, checkStyle, watchUrl, MESSAGE_MAX } from "./shared.js";

// paste your existing firebaseConfig object here (it's public browser config, not a secret)
const firebaseConfig = {
    apiKey: "AIzaSyDSPDpesac84ingPxOC1A8ODeyY-K6yn0c",
    authDomain: "tree-bcfcb.firebaseapp.com",
    databaseURL: "https://tree-bcfcb-default-rtdb.firebaseio.com",
    projectId: "tree-bcfcb",
    storageBucket: "tree-bcfcb.firebasestorage.app",
    messagingSenderId: "340831242635",
    appId: "1:340831242635:web:acb3a2a12111056132078e",
    measurementId: "G-XYR5LFZVTQ"
};

// ---------- elements ----------
const count = document.getElementById("count");
const status = document.getElementById("status");
const createButton = document.getElementById("createButton");
const treeEmpty = document.getElementById("treeEmpty");
const ornaments = document.getElementById("ornaments");

const createDialog = document.getElementById("createDialog");
const giftForm = document.getElementById("giftForm");
const searchInput = document.getElementById("searchInput");
const searchButton = document.getElementById("searchButton");
const searchStatus = document.getElementById("searchStatus");
const searchResults = document.getElementById("searchResults");
const selected = document.getElementById("selected");
const selThumb = document.getElementById("selThumb");
const selThumbFallback = document.getElementById("selThumbFallback");
const selTitle = document.getElementById("selTitle");
const selArtist = document.getElementById("selArtist");
const clearSelection = document.getElementById("clearSelection");
const nameInput = document.getElementById("nameInput");
const messageInput = document.getElementById("messageInput");
const charCount = document.getElementById("charCount");
const discPreview = document.getElementById("discPreview");
const discThumb = document.getElementById("discThumb");
const discFallback = document.getElementById("discFallback");
const placeMap = document.getElementById("placeMap");
const marker = document.getElementById("marker");
const formError = document.getElementById("formError");
const saveButton = document.getElementById("saveButton");
const cancelButton = document.getElementById("cancelButton");

const detailDialog = document.getElementById("detailDialog");
const detailThumb = document.getElementById("detailThumb");
const detailFallback = document.getElementById("detailFallback");
const detailTitle = document.getElementById("detailTitle");
const detailArtist = document.getElementById("detailArtist");
const detailMessage = document.getElementById("detailMessage");
const detailMeta = document.getElementById("detailMeta");
const detailLink = document.getElementById("detailLink");
const detailClose = document.getElementById("detailClose");

const authLabel = document.getElementById("authLabel");
const authButton = document.getElementById("authButton");
const authDialog = document.getElementById("authDialog");
const authNote = document.getElementById("authNote");
const authError = document.getElementById("authError");
const ghButton = document.getElementById("ghButton");
const guestButton = document.getElementById("guestButton");
const authEmail = document.getElementById("authEmail");
const authPassword = document.getElementById("authPassword");
const signInButton = document.getElementById("signInButton");
const signUpButton = document.getElementById("signUpButton");
const authCancel = document.getElementById("authCancel");

const toast = document.getElementById("toast");

// ---------- little helpers ----------
// sets a thumbnail, falls back to a music note if it's missing or dies while loading
function setThumb(img, fallback, url, alt) {
    img.onerror = null;
    if (!url) {
        img.hidden = true;
        img.removeAttribute("src");
        fallback.hidden = false;
        return;
    }
    img.alt = alt || "";
    img.hidden = false;
    fallback.hidden = true;
    img.onerror = function () {
        img.hidden = true;
        img.removeAttribute("src");
        fallback.hidden = false;
    };
    img.src = url;
}

// the gift images, keyed by the style value stored in the record
const GIFT_PNG = {
    gold: "gift1.png", // green bauble
    crimson: "gift5.png", // red present
    mint: "gift2.png", // gingerbread
    ice: "gift3.png", // blue present
    violet: "gift4.png", // purple present
};

function giftFor(style) {
    return GIFT_PNG[style] || GIFT_PNG.gold;
}

function showGiftPreview(style) {
    const s = checkStyle(style);
    discPreview.className = "preview-gift st-" + s;
    setThumb(discThumb, discFallback, giftFor(s), "");
}

function setStatus(el, kind, msg) {
    if (!msg) {
        el.hidden = true;
        el.textContent = "";
        el.className = "";
        return;
    }
    el.hidden = false;
    el.className = kind === "err" ? "err" : "";
    el.textContent = msg;
}

let toastTimer = null;
function showToast(msg) {
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.hidden = true), 4500);
}

// ---------- firebase ----------
// shared tree, everyone sees everything
let giftsRef = null;
let dbState = "loading"; // loading | ok | broken | offline
const live = new Map(); // key -> ornament element, stops us rendering a record twice

function updateCount() {
    const n = live.size;

    if (dbState === "loading") {
        count.textContent = "loading gifts…";
        treeEmpty.textContent = "loading the tree…";
    } else if (dbState === "offline") {
        count.textContent = "tree offline";
        treeEmpty.textContent = "The shared tree isn't connected — see the README for Firebase setup.";
    } else if (dbState === "broken" && n === 0) {
        count.textContent = "gifts unavailable";
        treeEmpty.textContent = "Couldn't load the gifts. Check your connection and reload.";
    } else {
        count.textContent = n === 0 ? "no gifts yet" : n + (n === 1 ? " gift" : " gifts") + " on the tree";
        treeEmpty.textContent = "No gifts yet — be the first to hang one!";
    }

    treeEmpty.hidden = n > 0 || dbState === "loading";
}

function dbError() {
    dbState = live.size > 0 ? "ok" : "broken";
    updateCount();
    setStatus(status, "err", "Couldn't load the gifts from the tree. Check your connection and reload the page.");
}

function makeOrnament(key, gift) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ornament st-" + gift.style;
    btn.style.left = gift.x + "%";
    btn.style.top = gift.y + "%";
    btn.setAttribute("aria-label", gift.title + " by " + gift.artist + ". Open this music gift.");

    const img = document.createElement("img");
    img.alt = "";
    img.loading = "lazy";
    const fb = document.createElement("span");
    fb.className = "fb";
    fb.textContent = "♪";
    fb.setAttribute("aria-hidden", "true");
    setThumb(img, fb, giftFor(gift.style), "");

    // hover/focus card — aria-hidden because the button's label already says all this
    const pop = document.createElement("span");
    pop.className = "pop";
    pop.setAttribute("aria-hidden", "true");
    const pimg = document.createElement("img");
    pimg.alt = "";
    const pfb = document.createElement("span");
    pfb.className = "fb";
    pfb.textContent = "♪";
    setThumb(pimg, pfb, gift.thumbnail, "");
    const txt = document.createElement("span");
    txt.className = "txt";
    const t1 = document.createElement("strong");
    t1.textContent = gift.title;
    const t2 = document.createElement("span");
    t2.textContent = gift.artist;
    txt.append(t1, t2);
    pop.append(pimg, pfb, txt);

    btn.append(img, pop);
    btn.addEventListener("click", () => openDetail(gift));
    return btn;
}

function added(snap) {
    if (!snap.key || live.has(snap.key)) return;
    const res = checkGift(snap.val());
    if (!res.ok) {
        console.log("skipping bad record", snap.key);
        return;
    }
    live.set(snap.key, makeOrnament(snap.key, res.value));
    updateCount();
}

function changed(snap) {
    const old = live.get(snap.key);
    const res = checkGift(snap.val());
    if (!res.ok) {
        if (old) old.remove();
        live.delete(snap.key);
        updateCount();
        return;
    }
    if (old) old.remove();
    live.set(snap.key, makeOrnament(snap.key, res.value));
    updateCount();
}

function removed(snap) {
    const old = live.get(snap.key);
    if (old) old.remove();
    live.delete(snap.key);
    updateCount();
}

function initFirebase() {
    try {
        if (!window.firebase) throw new Error("no firebase");
        window.firebase.initializeApp(firebaseConfig);
    } catch (e) {
        dbState = "offline";
        updateCount();
        setStatus(status, "err", "The shared tree couldn't start (Firebase setup). Searching and previewing still work — see the README.");
        return;
    }

    giftsRef = window.firebase.database().ref("gifts");

    // whoever signs in — github, email, or a guest
    window.firebase.auth().onAuthStateChanged((user) => updateAuthUi(user));

    giftsRef.on("child_added", added, dbError);
    giftsRef.on("child_changed", changed, dbError);
    giftsRef.on("child_removed", removed, dbError);

    dbState = "ok";
    updateCount();
}

window.addEventListener("pagehide", () => {
    if (giftsRef) giftsRef.off();
});

// ---------- detail dialog ----------
let detailOpener = null;

function openDetail(gift) {
    detailOpener = document.activeElement;
    detailTitle.textContent = gift.title;
    detailArtist.textContent = gift.artist;
    detailMessage.textContent = gift.message ? "“" + gift.message + "”" : "No message was left with this gift.";

    const bits = [];
    if (gift.name) bits.push("from " + gift.name);
    const d = new Date(gift.createdAt);
    if (isFinite(d.getTime())) bits.push(d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }));
    detailMeta.textContent = bits.join(" · ");

    setThumb(detailThumb, detailFallback, gift.thumbnail, "Cover image for " + gift.title);
    detailLink.href = watchUrl(gift.videoId);

    if (!detailDialog.open) detailDialog.showModal();
}

detailClose.addEventListener("click", () => detailDialog.close());
detailDialog.addEventListener("close", () => {
    if (detailOpener) detailOpener.focus();
    detailOpener = null;
});

// ---------- create dialog ----------
let createOpener = null;
let pendingCreate = false; // sign-in was triggered from the create button

function openCreate() {
    createOpener = document.activeElement;
    if (!createDialog.open) createDialog.showModal();
    searchInput.focus();
}

createButton.addEventListener("click", () => {
    if (window.firebase.auth().currentUser) {
        openCreate();
    } else {
        // you have to be signed in before you can hang anything
        pendingCreate = true;
        openAuth("Sign in to create a music gift — GitHub or email, your call.");
    }
});

cancelButton.addEventListener("click", () => createDialog.close());

// fires for cancel button, Esc and successful save alike — resets so nothing stale sticks around
createDialog.addEventListener("close", () => {
    resetForm();
    if (createOpener) createOpener.focus();
    createOpener = null;
});

function resetForm() {
    searchSeq++;
    if (searcher) searcher.abort();
    clearTimeout(debounce);
    searchInput.value = "";
    searchResults.replaceChildren();
    setStatus(searchStatus, "", "");

    pick = null;
    selected.hidden = true;
    setThumb(selThumb, selThumbFallback, "", "");

    const gold = giftForm.querySelector("input[value='gold']");
    if (gold) gold.checked = true;
    showGiftPreview("gold");

    nameInput.value = "";
    messageInput.value = "";
    updateChars();

    setPlace(50, 40);
    formError.hidden = true;
    formError.textContent = "";

    saving = false;
    saveButton.classList.remove("loading");
    saveButton.textContent = "Hang it on the tree";
    refreshSave();
}

// ---------- search ----------
let debounce = null;
let searcher = null;
let searchSeq = 0;
let pick = null; // the chosen track
let saving = false;

function refreshSave() {
    saveButton.disabled = saving || !pick;
}

function scheduleSearch() {
    clearTimeout(debounce);
    debounce = setTimeout(runSearch, 400);
}

async function runSearch() {
    clearTimeout(debounce);

    const check = checkQuery(searchInput.value);
    if (!check.ok) {
        searchResults.replaceChildren();
        setStatus(searchStatus, searchInput.value.trim() === "" ? "" : "err", check.message);
        return;
    }

    const seq = ++searchSeq;
    if (searcher) searcher.abort();
    searcher = new AbortController();

    searchResults.replaceChildren();
    setStatus(searchStatus, "", "searching YouTube…");

    try {
        const res = await fetch("/api/search?q=" + encodeURIComponent(check.query), {
            signal: searcher.signal,
            headers: { Accept: "application/json" },
        });
        const data = await res.json().catch(() => null);

        if (seq !== searchSeq) return; // newer query already took over

        if (!res.ok || !data || data.error) {
            const msg = data && data.error && data.error.message ? data.error.message : "Search is unavailable right now. Try again in a bit.";
            setStatus(searchStatus, "err", msg);
            return;
        }

        const items = checkItems(data).items;
        if (seq !== searchSeq) return;

        if (items.length === 0) {
            setStatus(searchStatus, "", "No videos matched “" + check.query + "”. Try different words.");
            return;
        }

        setStatus(searchStatus, "", "");
        showResults(items);
    } catch (e) {
        if (e && e.name === "AbortError") return;
        if (seq !== searchSeq) return;
        setStatus(searchStatus, "err", "Couldn't reach the search service. Check your connection and try again.");
    }
}

function showResults(items) {
    for (const item of items) {
        const li = document.createElement("li");

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "result";
        btn.dataset.id = item.videoId;
        const on = pick && pick.videoId === item.videoId;
        btn.setAttribute("aria-pressed", String(on));

        const thumb = document.createElement("span");
        thumb.className = "thumb";
        const img = document.createElement("img");
        img.alt = "";
        img.loading = "lazy";
        const fb = document.createElement("span");
        fb.textContent = "♪";
        setThumb(img, fb, item.thumbnail, "");
        thumb.append(img, fb);

        const txt = document.createElement("span");
        txt.className = "txt";
        const t1 = document.createElement("span");
        t1.className = "title";
        t1.textContent = item.title;
        const t2 = document.createElement("span");
        t2.className = "artist";
        t2.textContent = item.artist;
        txt.append(t1, t2);

        const badge = document.createElement("span");
        badge.className = "badge";
        badge.textContent = "✓ selected";
        badge.hidden = !on;

        btn.append(thumb, txt, badge);
        btn.addEventListener("click", () => choose(item));
        li.append(btn);
        searchResults.append(li);
    }
}

function choose(item) {
    pick = item;

    for (const b of searchResults.querySelectorAll(".result")) {
        const on = b.dataset.id === item.videoId;
        b.setAttribute("aria-pressed", String(on));
        b.querySelector(".badge").hidden = !on;
    }

    selected.hidden = false;
    selTitle.textContent = item.title;
    selArtist.textContent = item.artist;
    setThumb(selThumb, selThumbFallback, item.thumbnail, "Cover image for " + item.title);
    refreshSave();
}

clearSelection.addEventListener("click", () => {
    pick = null;
    selected.hidden = true;
    setThumb(selThumb, selThumbFallback, "", "");
    setThumb(discThumb, discFallback, "", "");
    for (const b of searchResults.querySelectorAll(".result")) {
        b.setAttribute("aria-pressed", "false");
        b.querySelector(".badge").hidden = true;
    }
    refreshSave();
    searchInput.focus();
});

searchInput.addEventListener("input", scheduleSearch);

// enter searches, but must not submit the gift form
searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
        e.preventDefault();
        runSearch();
    }
});

// same for the name box
nameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") e.preventDefault();
});

searchButton.addEventListener("click", runSearch);

// ---------- message counter + style picker ----------
function updateChars() {
    const left = MESSAGE_MAX - messageInput.value.length;
    charCount.textContent = left + (left === 1 ? " character" : " characters") + " left";
}

messageInput.addEventListener("input", updateChars);

giftForm.addEventListener("change", (e) => {
    if (e.target && e.target.name === "style") {
        showGiftPreview(e.target.value);
    }
});

// ---------- placement ----------
let place = { x: 50, y: 40 };

function setPlace(x, y) {
    place = clampPos(x, y);
    marker.style.left = place.x + "%";
    marker.style.top = place.y + "%";
}

placeMap.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    placeMap.focus();
    const box = placeMap.getBoundingClientRect();
    if (box.width && box.height) {
        setPlace(((e.clientX - box.left) / box.width) * 100, ((e.clientY - box.top) / box.height) * 100);
    }
});

placeMap.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 10 : 4;
    let x = place.x;
    let y = place.y;

    if (e.key === "ArrowLeft") x -= step;
    else if (e.key === "ArrowRight") x += step;
    else if (e.key === "ArrowUp") y -= step;
    else if (e.key === "ArrowDown") y += step;
    else if (e.key === "Home") {
        e.preventDefault();
        setPlace(50, 40);
        return;
    } else return;

    e.preventDefault();
    setPlace(x, y);
});

// ---------- signing in ----------
let authOpener = null;

function updateAuthUi(user) {
    if (user) {
        const who = user.displayName || user.email || (user.isAnonymous ? "guest" : "friend");
        authLabel.textContent = "signed in as " + who;
        authButton.textContent = "Sign out";
        if (!nameInput.value && user.displayName) nameInput.value = user.displayName;
    } else {
        authLabel.textContent = "not signed in";
        authButton.textContent = "Sign in";
    }
}

function openAuth(note) {
    authOpener = document.activeElement;
    authNote.textContent = note || "Pick a way to sign in — it's only so your gift can be saved and credited to you.";
    authError.hidden = true;
    authError.textContent = "";
    if (!authDialog.open) authDialog.showModal();
}

// firebase error codes -> something a human can act on
function authFail(err) {
    const code = err && err.code ? err.code : "";
    const messages = {
        "auth/popup-closed-by-user": "The sign-in window was closed before it finished.",
        "auth/cancelled-popup-request": "The sign-in window was closed before it finished.",
        "auth/account-exists-with-different-credential": "That email already belongs to a different sign-in method.",
        "auth/email-already-in-use": "That email already has an account — try Sign in instead.",
        "auth/invalid-credential": "Wrong email or password.",
        "auth/invalid-login-credentials": "Wrong email or password.",
        "auth/wrong-password": "Wrong email or password.",
        "auth/weak-password": "Password needs at least 6 characters.",
        "auth/invalid-email": "That email doesn't look right.",
        "auth/operation-not-allowed": "That sign-in method isn't switched on in Firebase.",
        "auth/unauthorized-domain": "This domain isn't allowed yet — add it under Authentication → Settings → Authorized domains.",
        "auth/network-request-failed": "Couldn't reach Firebase — check your connection.",
    };
    authError.hidden = false;
    authError.textContent = messages[code] || "Couldn't sign in. Please try again.";
}

function authDone(msg) {
    const shouldOpenCreate = pendingCreate;
    pendingCreate = false;
    showToast(msg);
    authDialog.close();
    if (shouldOpenCreate) setTimeout(openCreate, 0); // after the auth dialog's own close handler
}

authButton.addEventListener("click", () => {
    if (window.firebase.auth().currentUser) {
        window.firebase.auth().signOut();
    } else {
        openAuth();
    }
});

authCancel.addEventListener("click", () => authDialog.close());

authDialog.addEventListener("close", () => {
    pendingCreate = false;
    authPassword.value = "";
    if (authOpener) authOpener.focus();
    authOpener = null;
});

// popup has to be kicked off inside the click handler or browsers block it
ghButton.addEventListener("click", async () => {
    authError.hidden = true;
    try {
        await window.firebase.auth().signInWithPopup(new window.firebase.auth.GithubAuthProvider());
        authDone("Signed in with GitHub 🎉");
    } catch (e) {
        authFail(e);
    }
});

// anonymous sign-in — no email, no password, still a real auth session
guestButton.addEventListener("click", async () => {
    authError.hidden = true;
    try {
        await window.firebase.auth().signInAnonymously();
        authDone("Signed in as a guest 🎉");
    } catch (e) {
        authFail(e);
    }
});

async function emailAuth(kind) {
    const email = authEmail.value.trim();
    const password = authPassword.value;
    if (!email || !password) {
        authError.hidden = false;
        authError.textContent = "Enter an email and a password first.";
        return;
    }
    authError.hidden = true;
    try {
        const auth = window.firebase.auth();
        if (kind === "up") {
            await auth.createUserWithEmailAndPassword(email, password);
            authDone("Account created 🎉");
        } else {
            await auth.signInWithEmailAndPassword(email, password);
            authDone("Signed in 🎉");
        }
    } catch (e) {
        authFail(e);
    }
}

signInButton.addEventListener("click", () => emailAuth("in"));
signUpButton.addEventListener("click", () => emailAuth("up"));

authPassword.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
        e.preventDefault();
        emailAuth("in");
    }
});

// ---------- saving ----------
giftForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (saving) return;

    formError.hidden = true;
    formError.textContent = "";

    if (!pick) {
        showError("Pick a song from the search results first.");
        return;
    }

    const style = giftForm.querySelector("input[name='style']:checked");
    const res = checkGift({
        videoId: pick.videoId,
        title: pick.title,
        artist: pick.artist,
        thumbnail: pick.thumbnail,
        message: messageInput.value,
        name: nameInput.value,
        style: style ? style.value : undefined,
        x: place.x,
        y: place.y,
        createdAt: Date.now(),
    });

    if (!res.ok) {
        showError(res.message);
        return;
    }

    if (!giftsRef) {
        showError("The shared tree isn't set up, so gifts can't be saved — see the README (Firebase).");
        return;
    }

    const user = window.firebase.auth().currentUser;
    if (!user) {
        showError("Sign in first, then hit save again — your form is still here.");
        openAuth("Sign in to hang your gift — your form is still here.");
        return;
    }

    // double-submit guard
    saving = true;
    const label = saveButton.textContent;
    saveButton.disabled = true;
    saveButton.textContent = "hanging your gift…";
    saveButton.classList.add("loading");

    try {
        await giftsRef.push(Object.assign({}, res.value, { owner: user.uid }));
        showToast("Your music gift is on the tree! 🎉");
        createDialog.close(); // only closes once it's really saved
    } catch (err) {
        showError("Couldn't save your gift — check your connection and try again. Your form is still here.");
    } finally {
        saving = false;
        saveButton.classList.remove("loading");
        saveButton.textContent = label;
        refreshSave();
    }
});

function showError(msg) {
    formError.hidden = false;
    formError.textContent = msg;
}

// ---------- start ----------
setPlace(50, 40);
showGiftPreview("gold");
updateChars();
refreshSave();
updateCount();
initFirebase();
