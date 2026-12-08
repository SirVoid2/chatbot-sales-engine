(() => {
  "use strict";
  const script = document.currentScript;
  const id = script?.dataset.chatbot;
  const host = script?.dataset.host;
  if (!id || !host) return;
  const root = document.createElement("div");
  root.style.cssText =
    "position:fixed;bottom:24px;right:24px;z-index:2147483000";
  document.body.append(root);
  const shadow = root.attachShadow({ mode: "open" });
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = host + "/widget.css";
  shadow.append(css);
  const toggle = document.createElement("button");
  toggle.textContent = "Chat with us";
  toggle.setAttribute("aria-expanded", "false");
  shadow.append(toggle);
  const panel = document.createElement("section");
  panel.hidden = true;
  panel.setAttribute("aria-label", "Business chat assistant");
  shadow.append(panel);
  const title = document.createElement("h2");
  panel.append(title);
  const log = document.createElement("div");
  log.className = "messages";
  log.setAttribute("aria-live", "polite");
  panel.append(log);
  const message = (text, role) => {
    const p = document.createElement("p");
    p.className = role;
    p.textContent = text;
    log.append(p);
    log.scrollTop = log.scrollHeight;
  };
  const form = document.createElement("form");
  const input = document.createElement("input");
  input.placeholder = "Ask a question…";
  input.maxLength = 1500;
  input.required = true;
  input.setAttribute("aria-label", "Your question");
  const send = document.createElement("button");
  send.textContent = "Send";
  form.append(input, send);
  panel.append(form);
  const contact = document.createElement("a");
  contact.textContent = "Official contact page";
  contact.target = "_blank";
  contact.rel = "noopener noreferrer";
  panel.append(contact);
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "Request a follow-up";
  details.append(summary);
  const lead = document.createElement("form");
  const name = document.createElement("input");
  name.placeholder = "Your name";
  name.required = true;
  name.maxLength = 100;
  name.setAttribute("aria-label", "Your name");
  const email = document.createElement("input");
  email.type = "email";
  email.placeholder = "Your email";
  email.required = true;
  email.setAttribute("aria-label", "Your email");
  const label = document.createElement("label");
  const consent = document.createElement("input");
  consent.type = "checkbox";
  consent.required = true;
  label.append(
    consent,
    document.createTextNode(
      "I consent to this business contacting me about my inquiry.",
    ),
  );
  const submit = document.createElement("button");
  submit.textContent = "Request follow-up";
  lead.append(name, email, label, submit);
  details.append(lead);
  panel.append(details);
  toggle.onclick = () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden) input.focus();
  };
  const request = async (data) => {
    const r = await fetch(host + "/api/chat/" + encodeURIComponent(id), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!r.ok)
      throw Error(
        "The assistant is unavailable. Please use the official contact page.",
      );
    return r.json();
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const question = input.value;
    message(question, "visitor");
    input.value = "";
    send.disabled = true;
    try {
      const data = await request({ question });
      message(data.answer, "assistant");
    } catch (e) {
      message(e.message, "assistant");
    } finally {
      send.disabled = false;
    }
  };
  lead.onsubmit = async (e) => {
    e.preventDefault();
    submit.disabled = true;
    try {
      await request({
        question: "Please direct my inquiry to the business.",
        lead: {
          name: name.value,
          email: email.value,
          consent: consent.checked,
        },
      });
      message("Your follow-up request was recorded.", "assistant");
      lead.reset();
    } catch (e) {
      message(e.message, "assistant");
    } finally {
      submit.disabled = false;
    }
  };
  fetch(host + "/api/chat/" + encodeURIComponent(id))
    .then(async (r) => {
      if (!r.ok) throw Error();
      return r.json();
    })
    .then(({ config }) => {
      title.textContent = config.name;
      toggle.style.backgroundColor = config.color;
      message(config.greeting, "assistant");
      const url = new URL(config.contact_url);
      if (["http:", "https:"].includes(url.protocol)) contact.href = url.href;
    })
    .catch(() => {
      title.textContent = "Assistant unavailable";
      message(
        "Please contact the business through its official website.",
        "assistant",
      );
      form.hidden = true;
      details.hidden = true;
    });
})();
