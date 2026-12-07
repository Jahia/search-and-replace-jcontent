// A synthetic `mouseover` never sets the CSS `:hover` state; a move of the real pointer through the DevTools Protocol does
// Headless Electron drops the key events of the protocol, so no key is pressed here

type Point = {x: number; y: number};

// The runner gives the app window no `frameElement`: its iframe is found in the parent document
const frameOf = (view: Window): HTMLElement | undefined => (view.frameElement as HTMLElement | null)
    || Array.from(view.parent.document.querySelectorAll('iframe')).find(frame => frame.contentWindow === view);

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

// Cypress.automation sends at once: in cy.then, the event goes when the chain reaches it, not when the test queues it
const movePointer = ({x, y}: Point): Cypress.Chainable<unknown> => cy.then(() =>
    Cypress.automation('remote:debugger:protocol', {command: 'Input.dispatchMouseEvent', params: {type: 'mouseMoved', x, y}}));

const pressPointer = ({x, y}: Point, type: 'mousePressed' | 'mouseReleased'): Cypress.Chainable<unknown> => cy.then(() =>
    Cypress.automation('remote:debugger:protocol', {command: 'Input.dispatchMouseEvent', params: {type, x, y, button: 'left', clickCount: 1}}));

export const clickWithPointer = (subject: JQuery<HTMLElement>): Cypress.Chainable<JQuery<HTMLElement>> => {
    Cypress.log({name: 'clickWithPointer', $el: subject});
    const point = centreInTopWindow(subject[0]);
    return movePointer(point)
        .then(() => pressPointer(point, 'mousePressed'))
        .then(() => pressPointer(point, 'mouseReleased'))
        .then(() => subject);
};

export const movePointerOver = (subject: JQuery<HTMLElement>): Cypress.Chainable<JQuery<HTMLElement>> => {
    Cypress.log({name: 'movePointerOver', $el: subject});
    return movePointer(centreInTopWindow(subject[0])).then(() => subject);
};

export const movePointerAway = (): Cypress.Chainable<unknown> => {
    Cypress.log({name: 'movePointerAway'});
    return movePointer({x: 0, y: 0});
};

// A turn of the wheel over the element, sideways: a negative deltaX scrolls to the left
export const wheelSideways = (subject: JQuery<HTMLElement>, deltaX: number): Cypress.Chainable<JQuery<HTMLElement>> => {
    Cypress.log({name: 'wheelSideways', $el: subject, message: String(deltaX)});
    const {x, y} = centreInTopWindow(subject[0]);
    return movePointer({x, y})
        .then(() => Cypress.automation('remote:debugger:protocol', {command: 'Input.dispatchMouseEvent', params: {type: 'mouseWheel', x, y, deltaX, deltaY: 0}}))
        .then(() => subject);
};
