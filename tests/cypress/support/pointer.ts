/**
 * The real pointer of the browser, moved through the Chrome DevTools Protocol (Chrome and Electron). A
 * synthetic `mouseover` never sets the CSS `:hover` state; a move of the real pointer does, as when an
 * editor moves the mouse. Headless Electron drops the key events of the protocol, so no key is pressed here.
 */

type Point = {x: number; y: number};

// The runner gives the app window no `frameElement`: its iframe is found in the parent document
const frameOf = (view: Window): HTMLElement | undefined => (view.frameElement as HTMLElement | null)
    || Array.from(view.parent.document.querySelectorAll('iframe')).find(frame => frame.contentWindow === view);

/** The centre of `element`, in the coordinates of the top window, through the frames of the Cypress runner and their scale. */
const centreInTopWindow = (element: HTMLElement): Point => {
    const box = element.getBoundingClientRect();
    let point = {x: box.left + (box.width / 2), y: box.top + (box.height / 2)};
    let view: Window | null = element.ownerDocument.defaultView;
    while (view && view !== view.top) {
        const frame = frameOf(view);
        if (!frame) {
            throw new Error('movePointerOver: no frame holds the window of the element');
        }
        const frameBox = frame.getBoundingClientRect();
        // The runner scales the app to fit its pane
        const scale = frameBox.width / frame.offsetWidth;
        point = {x: frameBox.left + (point.x * scale), y: frameBox.top + (point.y * scale)};
        view = view.parent;
    }

    return point;
};

const movePointer = ({x, y}: Point): Cypress.Chainable<unknown> => cy.wrap(
    Cypress.automation('remote:debugger:protocol', {command: 'Input.dispatchMouseEvent', params: {type: 'mouseMoved', x, y}}),
    {log: false}
);

/** Moves the real pointer over the centre of the subject, which stays the subject. */
export const movePointerOver = (subject: JQuery<HTMLElement>): Cypress.Chainable<JQuery<HTMLElement>> => {
    Cypress.log({name: 'movePointerOver', $el: subject});
    return movePointer(centreInTopWindow(subject[0])).then(() => subject);
};

/** Moves the real pointer to the top left corner of the runner, away from the app. */
export const movePointerAway = (): Cypress.Chainable<unknown> => {
    Cypress.log({name: 'movePointerAway'});
    return movePointer({x: 0, y: 0});
};
