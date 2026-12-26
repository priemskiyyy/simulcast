import type { Page, Pager, PagerState, WardEvents } from "src/pager";

/** The pager system, played by the test. It says things at once, and as rudely as the types allow. */
export class FakePager implements Pager {
  state: PagerState = "dialing";
  isClosed = 0;
  wards = new Map<string, WardEvents>();
  joins: string[] = [];
  #listeners = new Set<(state: PagerState) => void>();

  onState = (listener: (state: PagerState) => void) => {
    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  };

  join = (ward: string, events: WardEvents) => {
    if (this.wards.has(ward)) {
      throw new Error(`Joined twice: ${ward}`);
    }

    this.joins.push(ward);
    this.wards.set(ward, events);

    return () => {
      this.wards.delete(ward);
    };
  };

  close = () => {
    this.isClosed += 1;
  };

  say = (state: PagerState) => {
    this.state = state;

    for (const listener of [...this.#listeners]) {
      listener(state);
    }
  };

  page = (ward: string, page: Page) => this.wards.get(ward)?.page(page);
}
