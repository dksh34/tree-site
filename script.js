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

firebase.initializeApp(firebaseConfig);
const notebook = firebase.database().ref("gifts");

const tree = document.getElementById("tree");
const count = document.getElementById("count");
const hint = document.getElementById("hint");
const hangButton = document.getElementById("hangButton");
const cancelButton = document.getElementById("cancelButton");

const writeBox = document.getElementById("writeBox");
const form = document.getElementById("form");
const nameInput = document.getElementById("nameInput");
const messageInput = document.getElementById("messageInput");
const formCancel = document.getElementById("formCancel");

const readBox = document.getElementById("readBox");
const readGift = document.getElementById("readGift");
const readMessage = document.getElementById("readMessage");
const readName = document.getElementById("readName");
const closeButton = document.getElementById("closeButton");

let tapX = 0;
let tapY = 0;
let giftCount = 0;
let placing = false;

function showGift(gift) {
    if (!gift || typeof gift !== "object") return;

    const image = document.createElement("img");
    image.src = gift.picture;
    image.className = "gift";
    image.style.left = gift.x + "%";
    image.style.top = gift.y + "%";
    image.alt = "Gift from " + gift.name;

    image.addEventListener("click", function (event) {
        event.stopPropagation();

        readGift.src = gift.picture;
        readGift.alt = "Gift from " + gift.name;
        readMessage.textContent = gift.message;
        readName.textContent = "from " + gift.name;
        readBox.showModal();
    });

    tree.appendChild(image);

    giftCount = giftCount + 1;
    count.textContent = "gifts: " + giftCount;
}

notebook.on("child_added", function (snapshot) {
    showGift(snapshot.val());
});

hangButton.addEventListener("click", function () {
    placing = true;
    tree.classList.add("placing");
    hint.hidden = false;
    hangButton.hidden = true;
    cancelButton.hidden = false;
});

function stopPlacing() {
    placing = false;
    tree.classList.remove("placing");
    hint.hidden = true;
    hangButton.hidden = false;
    cancelButton.hidden = true;
}

cancelButton.addEventListener("click", stopPlacing);

tree.addEventListener("click", function (event) {
    if (!placing) return;

    const box = tree.getBoundingClientRect();

    tapX = Math.round(
        (event.clientX - box.left) / box.width * 100
    );
    tapY = Math.round(
        (event.clientY - box.top) / box.height * 100
    );

    tapX = Math.min(96, Math.max(4, tapX));
    tapY = Math.min(96, Math.max(4, tapY));

    stopPlacing();
    writeBox.showModal();
});

form.addEventListener("submit", function (event) {
    event.preventDefault();

    const picture = form.querySelector(
        "input[name='gift']:checked"
    ).value;

    const name = nameInput.value.trim();
    const message = messageInput.value.trim();

    if (!name || !message) return;

    notebook.push({
        name: name,
        message: message,
        picture: picture,
        x: tapX,
        y: tapY
    });

    nameInput.value = "";
    messageInput.value = "";
    writeBox.close();
});

formCancel.addEventListener("click", function () {
    writeBox.close();
});

closeButton.addEventListener("click", function () {
    readBox.close();
});