import {TestUser} from './snr';

export type GraphqlOperation = {
    operationName?: string;
    variables?: {properties?: Array<{nodeUuid: string; name: string}>; replacementTerm?: string; language?: string};
};

export const operationOf = (body: GraphqlOperation | GraphqlOperation[], name: string): GraphqlOperation | undefined =>
    ([] as GraphqlOperation[]).concat(body).find(op => op?.operationName === name);

export const numbers = (count: number): string[] => Array.from({length: count}, (_, index) => String(index + 1).padStart(2, '0'));

export const search = (user: TestUser, siteKey: string, term: string): void => {
    cy.login(user.username, user.password);
    cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
    cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type(`${term}{enter}`);
};
