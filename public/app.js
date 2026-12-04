const requiredRows = [
  { key: "APP_ENV", label: "Environment", field: "environment", required: true },
  { key: "APP_REGION", label: "Region", field: "region", required: true },
  { key: "DEPLOYMENT_ID", label: "Deployment ID", field: "deploymentId", required: true },
  { key: "APP_VERSION", label: "App version", field: "version" },
  { key: "INSTANCE_ID", label: "Instance ID", field: "instanceId" },
  { key: "LOG_LEVEL", label: "Log level", field: "logLevel" },
  { key: "PORT", label: "Port", field: "port" },
];

const $ = (selector) => document.querySelector(selector);
const displayValue = (value) => (value === "not-configured" ? "Not configured" : String(value ?? "—"));

function setMetric(element, value) {
  element.textContent = displayValue(value);
  element.classList.toggle("unconfigured", value === "not-configured");
}

function renderConfig(config) {
  const list = $("#config-list");
  list.replaceChildren();

  for (const item of requiredRows) {
    const value = config[item.field];
    const isSet = value !== "not-configured" && value !== undefined && value !== null && value !== "";
    const row = document.createElement("div");
    row.className = "config-row";

    const key = document.createElement("div");
    key.className = "config-key";
    key.textContent = item.key;
    if (item.required) {
      const badge = document.createElement("span");
      badge.className = "config-required";
      badge.textContent = "required";
      key.append(badge);
    }

    const shownValue = document.createElement("div");
    shownValue.className = `config-value${isSet ? " is-set" : ""}`;
    shownValue.textContent = displayValue(value);
    shownValue.title = displayValue(value);

    const state = document.createElement("div");
    state.className = `config-state${isSet ? " is-set" : ""}`;
    const dot = document.createElement("span");
    dot.className = "config-state-dot";
    const stateText = document.createElement("span");
    stateText.textContent = isSet ? "Configured" : "Needs a value";
    state.append(dot, stateText);

    row.append(key, shownValue, state);
    list.append(row);
  }

  const required = requiredRows.filter((item) => item.required);
  const complete = required.filter((item) => config.configured?.[item.field]).length;
  $("#config-count").textContent = `${complete} / ${required.length} required values set`;
  $("#progress-label").textContent = `${complete} of ${required.length} required`;
  $("#progress-bar").style.width = `${(complete / required.length) * 100}%`;
}

function showReadiness(health, ready) {
  const banner = $(".status-banner");
  banner.classList.remove("warning", "offline");
  const healthCheck = $("#health-check");
  const readyCheck = $("#ready-check");
  healthCheck.textContent = health ? "200 OK" : "unavailable";
  healthCheck.className = `endpoint-check ${health ? "ok" : "fail"}`;
  readyCheck.textContent = ready.statusCode === 503 ? "503 · values needed" : ready.ok ? "200 OK" : "unavailable";
  readyCheck.className = `endpoint-check ${ready.ok ? "ok" : "fail"}`;
  $("#config-check").textContent = "200 OK";
  $("#config-check").className = "endpoint-check ok";

  if (!health) {
    banner.classList.add("offline");
    $("#status-title").textContent = "Service is not responding";
    $("#status-description").textContent = "Check that the application is running, then refresh this page.";
    $("#status-pill").textContent = "Offline";
  } else if (!ready.ok) {
    banner.classList.add("warning");
    $("#status-title").textContent = "Service is running · setup in progress";
    $("#status-description").textContent = `${ready.body.missing.length} required runtime value${ready.body.missing.length === 1 ? " is" : "s are"} still missing.`;
    $("#status-pill").textContent = "Needs setup";
  } else {
    $("#status-title").textContent = "All systems operational";
    $("#status-description").textContent = "Health and readiness checks are passing.";
    $("#status-pill").textContent = "Ready";
  }
}

async function getJson(path) {
  const response = await fetch(path, { cache: "no-store" });
  const body = await response.json();
  return { ok: response.ok, statusCode: response.status, body };
}

async function refreshStatus() {
  const button = $("#refresh-button");
  button.disabled = true;
  try {
    const [healthResult, readyResult, configResult] = await Promise.all([
      getJson("/api/health"),
      getJson("/api/ready"),
      getJson("/api/config"),
    ]);
    const config = configResult.body;
    setMetric($("#metric-environment"), config.environment);
    setMetric($("#metric-version"), config.version);
    setMetric($("#metric-region"), config.region);
    setMetric($("#metric-instance"), config.instanceId);
    $("#sidebar-service").textContent = config.name;
    $("#sidebar-env").textContent = displayValue(config.environment);
    $("#footer-version").textContent = `· ${config.version}`;
    $("#sidebar-dot").classList.toggle("healthy", healthResult.ok);
    renderConfig(config);
    showReadiness(healthResult.ok, readyResult);
  } catch {
    showReadiness(false, { ok: false, statusCode: 0, body: { missing: [] } });
    $("#health-check").textContent = "unavailable";
    $("#ready-check").textContent = "unavailable";
    $("#config-check").textContent = "unavailable";
    $("#health-check").className = "endpoint-check fail";
    $("#ready-check").className = "endpoint-check fail";
    $("#config-check").className = "endpoint-check fail";
  } finally {
    button.disabled = false;
  }
}

$("#refresh-button").addEventListener("click", refreshStatus);
refreshStatus();
