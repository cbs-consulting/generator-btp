import fs from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PIPELINE_YAML_PATH,
  applyBestPracticeDefaults,
  detailedAzureDevOpsPrompts,
  parseAzureRepoUrl,
} from "../azureDevOps.js";

describe("parseAzureRepoUrl", () => {
  it("parses organization URL, project, and repo", () => {
    expect(
      parseAzureRepoUrl("https://dev.azure.com/myorg/myproject/_git/my-repo"),
    ).toEqual({
      azureDevOpsOrgUrl: "https://dev.azure.com/myorg",
      azureProjectName: "myproject",
      repoName: "my-repo",
    });
  });

  it("tolerates a trailing slash and surrounding whitespace", () => {
    expect(
      parseAzureRepoUrl(
        "  https://dev.azure.com/org123/proj456/_git/repo789/  ",
      ),
    ).toEqual({
      azureDevOpsOrgUrl: "https://dev.azure.com/org123",
      azureProjectName: "proj456",
      repoName: "repo789",
    });
  });

  it("returns null for a non-Azure URL", () => {
    expect(parseAzureRepoUrl("https://github.com/org/repo")).toBeNull();
  });

  it.each([
    ["clone URL", "https://myorg@dev.azure.com/myorg/proj/_git/repo"],
    ["visualstudio.com", "https://myorg.visualstudio.com/proj/_git/repo"],
    [
      "visualstudio.com with the collection",
      "https://myorg.visualstudio.com/DefaultCollection/proj/_git/repo",
    ],
  ])("accepts the %s form", (_form, url) => {
    expect(parseAzureRepoUrl(url)).toEqual({
      azureDevOpsOrgUrl: "https://dev.azure.com/myorg",
      azureProjectName: "proj",
      repoName: "repo",
    });
  });

  it.each([
    "https://dev.azure.com/myorg/_git/My%20Project",
    "https://myorg.visualstudio.com/_git/My%20Project",
    "https://myorg.visualstudio.com/DefaultCollection/_git/My%20Project",
  ])("takes the project from the repository in the short URL %s", (url) => {
    expect(parseAzureRepoUrl(url)).toEqual({
      azureDevOpsOrgUrl: "https://dev.azure.com/myorg",
      azureProjectName: "My Project",
      repoName: "My Project",
    });
  });

  it("decodes project and repository names", () => {
    expect(
      parseAzureRepoUrl(
        "https://dev.azure.com/org/My%20Project/_git/B%C3%BCro",
      ),
    ).toMatchObject({ azureProjectName: "My Project", repoName: "Büro" });
  });

  it.each([
    "https://dev.azure.com/org/proj/repo",
    "https://dev.azure.com/org/proj/_git/",
    "https://dev.azure.com/org/proj/_git/repo?path=%2FREADME.md",
    "https://dev.azure.com/org/proj/_git/100%",
    "https://dev.azure.com/org/proj/_git/a%0AMIN_REVIEWERS=0",
    "https://dev.azure.com/org/a%2Fb/_git/repo",
    "https://dev.azure.com.example.com/org/proj/_git/repo",
    "https://example.com/visualstudio.com/proj/_git/repo",
  ])("returns null for %s", (url) => {
    expect(parseAzureRepoUrl(url)).toBeNull();
  });
});

describe("DEFAULT_PIPELINE_YAML_PATH", () => {
  it("is the pipeline file that the CAP generator writes", () => {
    const template = new URL(
      `../../generators/cap/templates/${DEFAULT_PIPELINE_YAML_PATH}`,
      import.meta.url,
    );
    expect(fs.existsSync(template)).toBe(true);
  });
});

describe("applyBestPracticeDefaults", () => {
  it("sets the recommended defaults and derives pipelineName from the normalized project", () => {
    const answers = { projectNameNormalized: "my-project" };

    applyBestPracticeDefaults(answers);

    expect(answers.mainBranch).toBe("main");
    expect(answers.devBranch).toBe("development");
    expect(answers.setDevBranchAsDefault).toBe(true);
    expect(answers.minReviewers).toBe(1);
    expect(answers.mainAllowRebase).toBe(false);
    expect(answers.pipelineName).toBe("my-project");
    expect(answers.pipelineYamlPath).toBe("azure-pipelines.yaml");
  });
});

describe("detailedAzureDevOpsPrompts", () => {
  it("uses the provided default pipeline name and asks for all policy settings", () => {
    const prompts = detailedAzureDevOpsPrompts("my-project");
    const byName = Object.fromEntries(prompts.map((p) => [p.name, p]));

    expect(byName.pipelineName.default).toBe("my-project");
    expect(byName.pipelineYamlPath.default).toBe("azure-pipelines.yaml");
    // Spot-check that the full policy set is present.
    expect(prompts).toHaveLength(15);
    expect(byName.mainBranch).toBeDefined();
    expect(byName.devAllowNoFastForward).toBeDefined();
  });

  it("takes only whole numbers as the number of reviewers", () => {
    const { validate } = detailedAzureDevOpsPrompts("my-project").find(
      ({ name }) => name === "minReviewers",
    );

    expect(validate(0)).toBe(true);
    expect(validate(2)).toBe(true);
    expect(validate(1.5)).toMatch(/whole number/);
    expect(validate(-1)).toMatch(/whole number/);
  });
});
