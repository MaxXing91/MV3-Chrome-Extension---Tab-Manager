const enterButton = document.getElementById("enterButton");
const setPasswordButton = document.getElementById("setPasswordButton");
const loginForm = document.getElementById("loginForm");
const setPasswordForm = document.getElementById("setPasswordForm");
const backButton = document.getElementById("backButton");

// Password stuff
const oldPass = document.getElementById("oldPass");
const newPass = document.getElementById("newPass");
const newPass2 = document.getElementById("newPass2");

// Press Set Password
setPasswordButton.addEventListener("click", (setClick) => {
  setClick.preventDefault(); // stops the form from submitting
  loginForm.classList.add("hidden");       // hide login form
  setPasswordForm.classList.remove("hidden"); // show password form
});

// Back to login fron set pass
backButton.addEventListener("click", (backClick) => {
  backClick.preventDefault();
  setPasswordForm.classList.add("hidden");
  loginForm.classList.remove("hidden");
});

// Set New Password
// Default Pasword: 0188
const oldPassword = chrome.storage.local.get("password", (pass) => {
  if (!pass.password) {
    chrome.storage.local.set({ password: "0188" });
  }
});


setPasswordForm.addEventListener("submit", async (submitPress) => {
  submitPress.preventDefault();

  const { password } = await chrome.storage.local.get("password");
  if (!password) return setMsg.textContent = "No existing password found.";

  // check old password
  if (oldPass.value !== password) {
    setMsg.textContent = "Old password is incorrect.";
    return;
  }

  // check new password match
  if (!newPass.value || newPass.value !== newPass2.value) {
    setMsg.textContent = "New passwords do not match.";
    return;
  }

  // update password
  await chrome.storage.local.set({ password: newPass.value });
  setMsg.textContent = "Password successfully updated! Returning to login...";

  // chrome.storage.local.get("password", (password) => {
  //   console.log(password);
  // });

  // reset after short delay
  setTimeout(() => {
    setPasswordForm.classList.add("hidden");
    loginForm.classList.remove("hidden");
    oldPass.value = newPass.value = newPass2.value = "";
    setMsg.textContent = "";
  }, 1000);
});

// document.addEventListener("keydown", (event) => {
//   // Get the key value
//   if (event.key == "l") {
//     chrome.storage.local.get("password", (data) => {
//       console.log(data);
//     });
//   }
// });

// Login
loginForm.addEventListener("submit", async (login) => {
  login.preventDefault();

  const entered = document.getElementById("loginPass").value;
  const { password } = await chrome.storage.local.get("password");

  if (entered !== password) {
    alert("Wrong password.");
    return;
  }

  window.location.href = "popup.html";
});


