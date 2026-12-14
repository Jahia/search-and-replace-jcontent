import { deleteUser } from "@jahia/cypress";
import {
  TestUser,
  addNodeTree,
  createTestSite,
  createTestUser,
  deleteTestSite,
} from "../support/snr";
import { search } from "../support/ui";

const HEADINGS = ["H1", "H2", "H3", "H4", "H5", "H6"];

// The reset of h1-h6 that the Moonstone CSS of another module, such as quick-find, brings to some page loads
const addHeadingReset = () =>
  cy.document().then((doc) => {
    const reset = doc.createElement("style");
    reset.textContent = "h1, h2, h3, h4, h5, h6 { font: inherit; }";
    doc.head.append(reset);
  });

// Each heading of the current and the new value: bold, in the size of the paragraph under it, which stays regular
const headingsShouldBeBoldText = () => {
  cy.get('[role=dialog] [data-snr-role="preview-property"] :is(h1, h2, h3, h4, h5, h6)').should(
    ($headings) => {
      expect($headings.get().map((heading) => heading.tagName)).to.deep.equal([
        ...HEADINGS,
        ...HEADINGS,
      ]);
      $headings.get().forEach((heading) => {
        const style = (element: Element) =>
          element.ownerDocument.defaultView!.getComputedStyle(element);
        const paragraph = heading.parentElement!.querySelector("p")!;
        expect(style(heading).fontWeight, `weight of ${heading.tagName}`).to.equal("700");
        expect(style(heading).fontSize, `size of ${heading.tagName}`).to.equal(
          style(paragraph).fontSize,
        );
        expect(style(paragraph).fontWeight, "weight of the paragraph").to.equal("400");
      });
    },
  );
};

describe("Search and replace - headings of a rich text in the preview", () => {
  const siteKey = "snr-headings";
  const admin: TestUser = { username: "snr-headings-admin", password: "snrAdmin1234" };

  before(() => {
    createTestSite(siteKey);
    addNodeTree(`/sites/${siteKey}/contents`, {
      name: "snr",
      type: "jnt:contentFolder",
      children: [
        {
          name: "balin",
          primaryNodeType: "jnt:bigText",
          properties: [
            {
              name: "text",
              language: "en",
              value:
                "<h1>Balin</h1><h2>In the books</h2><h3>On screen</h3><h4>Questions</h4><h5>Notes</h5><h6>Sources</h6><p>Balin led the Dwarves to Moria.</p>",
            },
          ],
        },
      ],
    });
    createTestUser(admin, `/sites/${siteKey}`, ["site-administrator"]);
  });

  afterEach(() => cy.logout());

  after(() => {
    deleteUser(admin.username);
    deleteTestSite(siteKey);
  });

  it("draws each heading in bold at the size of the text, whatever reset of h1-h6 the page loads", () => {
    search(admin, siteKey, "Dwarves");
    cy.get("table tbody tr").should("have.length", 1);
    cy.get("table thead input[type=checkbox]").click();
    cy.get('[data-snr-role="replace"]').click();
    cy.get("#snr-replacement-term").type("Dwarrows");
    cy.get('[data-snr-role="preview"]').click();
    cy.get('[role=dialog] [data-snr-role="preview-item"] button[aria-expanded="false"]').click();
    headingsShouldBeBoldText();

    addHeadingReset();
    headingsShouldBeBoldText();
  });
});
