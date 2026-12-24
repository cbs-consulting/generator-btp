import cds from "@sap/cds";

export class CatalogService extends cds.ApplicationService {
  <% if (features.typescript) { %>override <% } %>init() {
    return super.init();
  }
}

