import {TestUser} from './snr';

export type GraphqlOperation = {
    operationName?: string;
    variables?: {
        properties?: Array<{nodeUuid: string; name: string}>;
        replacementTerm?: string;
        language?: string;
        termToSearch?: string;
        matchCase?: boolean;
        wholeWord?: boolean;
        deepSearch?: boolean;
        searchMode?: string;
    };
};

export const operationOf = (body: GraphqlOperation | GraphqlOperation[], name: string): GraphqlOperation | undefined =>
    ([] as GraphqlOperation[]).concat(body).find(op => op?.operationName === name);

// jContent batches its GraphQL operations: the answer of one operation is one entry of an array
export const answerWithError = (operationName: string, message: string): void => {
    cy.intercept('POST', '**/modules/graphql', req => {
        const index = ([] as GraphqlOperation[]).concat(req.body).findIndex(op => op?.operationName === operationName);
        if (index >= 0) {
            req.continue(res => {
                const refusal = {data: null, errors: [{message}]};
                res.body = Array.isArray(res.body) ? res.body.map((answer: unknown, answerIndex: number) => (answerIndex === index ? refusal : answer)) : refusal;
            });
        }
    });
};

export const numbers = (count: number): string[] => Array.from({length: count}, (_, index) => String(index + 1).padStart(2, '0'));

export const search = (user: TestUser, siteKey: string, term: string): void => {
    cy.login(user.username, user.password);
    cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
    cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type(`${term}{enter}`);
};

// The box of the results table, which scrolls sideways when its columns need more width than it has
export const resultsBox = (): Cypress.Chainable<JQuery<HTMLElement>> => cy.get('[data-snr-role="results-scroll-box"]');

// The Moonstone pagination, under the box of the table
export const pagination = (): Cypress.Chainable<JQuery<HTMLElement>> => resultsBox().next();
