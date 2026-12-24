import cds from "@sap/cds";
<% if (features.ams) { -%>
import { amsCapPluginRuntime } from "@sap/ams";
import { beforeAll, describe, expect, it } from "vitest";
<% } else { -%>
import { describe, expect, it } from "vitest";
<% } -%>

const { GET, axios } = cds.test("./");
axios.defaults.auth = { username: "alice", password: "" };

describe("CatalogService OData APIs", () => {
<% if (features.ams) { -%>
  // The server answers with an error until AMS has loaded its policies
  beforeAll(() => amsCapPluginRuntime.ams.whenReady(10));

<% } -%>
  it("serves CatalogService.Books", async () => {
    const { data } = await GET`/odata/v4/catalog/Books`;
    expect(data.value).toContainEqual(expect.objectContaining({ ID: 1 }));
  });
});
