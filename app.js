const form = document.getElementById("clone-form");
const urlInput = document.getElementById("site-url");
const permission = document.getElementById("permission");
const startButton = document.getElementById("start-button");
const progressArea = document.getElementById("progress-area");
const progressTitle = document.getElementById("progress-title");
const progressMessage = document.getElementById("progress-message");
const result = document.getElementById("result");

document.getElementById("clear-url").addEventListener("click", () => {
  urlInput.value = "";
  urlInput.focus();
});

document.querySelectorAll("[data-scroll]").forEach(button => {
  button.addEventListener("click", () => {
    document.getElementById(button.dataset.scroll)?.scrollIntoView({ behavior: "smooth" });
    document.querySelectorAll(".nav-item").forEach(item => item.classList.toggle("active", item === button));
  });
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  result.hidden = true;

  if (!permission.checked) {
    alert("Please confirm that you own the website or have permission to archive it.");
    return;
  }

  let target;
  try {
    target = new URL(urlInput.value.trim());
    if (!["http:", "https:"].includes(target.protocol)) throw new Error("Only HTTP or HTTPS URLs are supported.");
  } catch (error) {
    alert(error.message || "Please enter a valid website URL.");
    return;
  }

  startButton.disabled = true;
  progressArea.hidden = false;
  progressTitle.textContent = "Analyzing accessible pages…";
  progressMessage.textContent = "Collecting same-domain pages and supported assets. Keep this page open.";

  try {
    const response = await fetch("/api/clone", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: target.href,
        maxPages: Number(document.getElementById("page-limit").value)
      })
    });

    if (!response.ok) {
      let message = "The scan could not be completed.";
      try { message = (await response.json()).error || message; } catch {}
      throw new Error(message);
    }

    progressTitle.textContent = "Building your ZIP archive…";
    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename = match ? match[1] : "legend-clone-project.zip";
    const link = document.createElement("a");
    const objectUrl = URL.createObjectURL(blob);
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);

    progressArea.hidden = true;
    result.hidden = false;
    result.innerHTML = "<b>Project archive created.</b><br>Your ZIP download should begin automatically. Open its README for limitations and next steps.";
  } catch (error) {
    progressArea.hidden = true;
    result.hidden = false;
    result.style.borderColor = "rgba(255,130,150,.3)";
    result.style.background = "rgba(255,100,130,.06)";
    result.style.color = "#ffc2cc";
    result.textContent = error.message;
  } finally {
    startButton.disabled = false;
  }
});