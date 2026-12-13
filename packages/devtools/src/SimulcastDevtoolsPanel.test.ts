import { within } from "@testing-library/dom";
import { afterEach, expect, test } from "vitest";
import { SimulcastDevtoolsPanel } from "src/SimulcastDevtoolsPanel";
import { embeddedStyles } from "src/styles";
import { createClient, getDevtoolsHost } from "src/testing/fixtures";

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

const createContainer = () =>
  document.body.appendChild(document.createElement("div"));

const viewOf = (shadow: ShadowRoot) => {
  const root = shadow.firstElementChild;

  if (!(root instanceof HTMLElement)) {
    throw new Error("Expected the devtools root inside the shadow root");
  }

  return within(root);
};

test("fills its container with the recording inspector and none of the overlay controls", async () => {
  const { client, publish } = createClient();
  const container = createContainer();
  const panel = new SimulcastDevtoolsPanel({ client });

  panel.mount(container);

  const { shadow } = getDevtoolsHost(container);
  const view = viewOf(shadow);

  expect(shadow.querySelector(".inspector")?.getAttribute("aria-label")).toBe(
    "Simulcast devtools",
  );
  expect(shadow.querySelector("style")?.textContent).toContain(embeddedStyles);
  expect(
    view.queryByRole("button", { name: "Open Simulcast devtools" }),
  ).toBeNull();
  expect(view.queryByRole("button", { name: "Close devtools" })).toBeNull();
  expect(view.queryByRole("button", { name: /^Dock to/ })).toBeNull();
  expect(view.queryByRole("separator", { name: "Resize devtools" })).toBeNull();
  client.connect();
  client.channel("rooms:one").subscribe(() => {});
  await publish("rooms:one", "message-created");
  expect(
    within(view.getByLabelText("Realtime channels")).getByText("rooms:one"),
  ).toBeTruthy();
  expect(shadow.textContent).toContain("message-created");
  view.getByRole("button", { name: "Pause" }).click();
  await publish("rooms:one", "while-paused");
  expect(shadow.textContent).not.toContain("while-paused");
  panel.unmount();
});

test("applies a new theme in place and follows the system without one", () => {
  const { client } = createClient();
  const container = createContainer();
  const panel = new SimulcastDevtoolsPanel({ client });

  panel.mount(container, { theme: "dark" });

  const { host } = getDevtoolsHost(container);

  expect(host.dataset.theme).toBe("dark");
  panel.mount(container, { theme: "light" });
  expect(container.childElementCount).toBe(1);
  expect(getDevtoolsHost(container).host).toBe(host);
  expect(host.dataset.theme).toBe("light");
  panel.mount(container);
  expect(host.hasAttribute("data-theme")).toBe(false);
  panel.unmount();
});

test("moves to a new container and stops rendering into the old one", async () => {
  const { client, publish } = createClient();
  const first = createContainer();
  const second = createContainer();
  const panel = new SimulcastDevtoolsPanel({ client });

  panel.mount(first);

  const { shadow: stale } = getDevtoolsHost(first);

  panel.mount(second);
  expect(first.childElementCount).toBe(0);
  client.connect();
  client.channel("rooms:one").subscribe(() => {});
  await publish("rooms:one", "after-move");
  expect(stale.textContent).not.toContain("after-move");
  expect(getDevtoolsHost(second).shadow.textContent).toContain("after-move");
  panel.unmount();
});

test("unmount removes the host and stops recording until the next mount", async () => {
  const { client, publish } = createClient();
  const container = createContainer();
  const panel = new SimulcastDevtoolsPanel({ client });

  panel.mount(container);
  client.connect();
  client.channel("rooms:one").subscribe(() => {});
  await publish("rooms:one", "before-unmount");
  panel.unmount();
  expect(container.childElementCount).toBe(0);
  await publish("rooms:one", "while-unmounted");
  panel.mount(container);

  const { shadow } = getDevtoolsHost(container);

  expect(shadow.textContent).toContain("before-unmount");
  expect(shadow.textContent).not.toContain("while-unmounted");
  panel.unmount();
});
