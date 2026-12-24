import fs from "node:fs";
import { join } from "node:path";

// Shared Azure DevOps prompt + URL helpers, used by both the CAP generator and
// the standalone setup-azure-devops generator. Keeping these in one place avoids
// the two generators drifting apart on URL parsing, branch-policy prompts, or
// the recommended best-practice defaults.

// The URL shapes that Azure DevOps shows for a repository. Its clone URLs carry
// a user name (https://ORG@dev.azure.com/...), and the repository named after
// its project has a short URL without the project.
const AZURE_REPO_URL_REGEXES = [
  /^https:\/\/(?:[^/@]+@)?dev\.azure\.com\/(?<org>[^/?#]+)\/(?:(?<project>[^/?#]+)\/)?_git\/(?<repo>[^/?#]+)\/?$/i,
  /^https:\/\/(?:[^/@]+@)?(?<org>[^/.@]+)\.visualstudio\.com\/(?:DefaultCollection\/)?(?:(?<project>[^/?#]+)\/)?_git\/(?<repo>[^/?#]+)\/?$/i,
];

// The CAP generator writes this file. The setup script has to register the same one.
export const DEFAULT_PIPELINE_YAML_PATH = "azure-pipelines.yaml";

/**
 * The pipeline file in a project: azure-pipelines.yaml, or azure-pipelines.yml
 * if the project only has that one, which is the name Azure DevOps suggests.
 *
 * @param {string} root - absolute path to the project root
 * @returns {string}
 */
export function findPipelineYaml(root) {
  const existing = [DEFAULT_PIPELINE_YAML_PATH, "azure-pipelines.yml"].find(
    (fileName) => fs.existsSync(join(root, fileName)),
  );
  return existing ?? DEFAULT_PIPELINE_YAML_PATH;
}

function hasControlCharacter(value) {
  return /\p{Cc}/u.test(value);
}

// azure-devops.env holds one setting per line, so a value cannot span lines.
function validateSetting(input) {
  if (input.trim() === "") {
    return "Must not be empty.";
  }
  return hasControlCharacter(input) ? "Must be a single line of text." : true;
}

/**
 * Prompt for the Azure DevOps repository URL (validated against the URL shapes
 * that parseAzureRepoUrl understands).
 */
export function azureRepoUrlPrompt() {
  return {
    type: "input",
    name: "azureRepoUrl",
    message:
      "Enter your Azure DevOps repository URL:\n  (Example: https://dev.azure.com/ORG_NAME/PROJECT_NAME/_git/REPO_NAME)\n  Your repository URL:",
    validate(input) {
      if (parseAzureRepoUrl(input)) {
        return true;
      }
      return "Invalid Azure DevOps repository URL. Expected format: https://dev.azure.com/ORG_NAME/PROJECT_NAME/_git/REPO_NAME";
    },
  };
}

/**
 * Prompt for whether to apply the recommended branch-policy/merge defaults.
 */
export function useBestPracticesPrompt() {
  return {
    type: "confirm",
    name: "useBestPractices",
    message:
      "Use recommended best practices for branch policies and merge strategies?\n  Choose no to customize settings in detail with best practices as defaults.",
    default: true,
  };
}

/**
 * Parses an Azure DevOps repository URL into its organization URL, project, and
 * repository names. The names are decoded ("My%20Project" -> "My Project"), as the
 * Azure CLI expects them. Returns null if the URL does not match a known shape.
 *
 * @param {string} url
 * @returns {{ azureDevOpsOrgUrl: string, azureProjectName: string, repoName: string } | null}
 */
export function parseAzureRepoUrl(url) {
  const groups = AZURE_REPO_URL_REGEXES.map(
    (regex) => url.trim().match(regex)?.groups,
  ).find(Boolean);
  if (!groups) {
    return null;
  }

  let project;
  let repo;
  try {
    repo = decodeURIComponent(groups.repo);
    project = groups.project ? decodeURIComponent(groups.project) : repo;
  } catch {
    // Not a valid percent-encoding, for example "100%"
    return null;
  }
  if ([project, repo].some((n) => n.includes("/") || hasControlCharacter(n))) {
    return null;
  }

  return {
    azureDevOpsOrgUrl: `https://dev.azure.com/${groups.org}`,
    azureProjectName: project,
    repoName: repo,
  };
}

/**
 * The detailed branch-policy and merge-strategy prompts shown when the user
 * declines the best-practice defaults.
 *
 * @param {string} defaultPipelineName - default for the Azure Pipeline name
 * @param {string} [defaultPipelineYamlPath] - default for the pipeline file
 */
export function detailedAzureDevOpsPrompts(
  defaultPipelineName,
  defaultPipelineYamlPath = DEFAULT_PIPELINE_YAML_PATH,
) {
  return [
    {
      type: "input",
      name: "mainBranch",
      message: "Enter the name of the main/production branch:",
      default: "main",
      validate: validateSetting,
    },
    {
      type: "input",
      name: "devBranch",
      message: "Enter the name of the development branch:",
      default: "development",
      validate: validateSetting,
    },
    {
      type: "confirm",
      name: "setDevBranchAsDefault",
      message: "Set development branch as the default branch?",
      default: true,
    },
    {
      type: "number",
      name: "minReviewers",
      message: "Minimum number of reviewers required for PRs to main:",
      default: 1,
      validate(input) {
        return Number.isInteger(input) && input >= 0
          ? true
          : "Must be a whole number, 0 or greater";
      },
    },
    {
      type: "confirm",
      name: "mainResetOnSourcePush",
      message:
        "Reset approvals when new commits are pushed to PRs (main branch)?",
      default: true,
    },
    {
      type: "confirm",
      name: "mainAllowSquashMerge",
      message: "Allow squash merge on main branch?",
      default: true,
    },
    {
      type: "confirm",
      name: "mainAllowRebaseMerge",
      message: "Allow rebase with merge commit on main branch?",
      default: true,
    },
    {
      type: "confirm",
      name: "mainAllowRebase",
      message: "Allow rebase and fast-forward on main branch?",
      default: false,
    },
    {
      type: "confirm",
      name: "mainAllowNoFastForward",
      message: "Allow basic merge (no fast-forward) on main branch?",
      default: false,
    },
    {
      type: "confirm",
      name: "devAllowSquashMerge",
      message: "Allow squash merge on development branch?",
      default: true,
    },
    {
      type: "confirm",
      name: "devAllowRebaseMerge",
      message: "Allow rebase with merge commit on development branch?",
      default: true,
    },
    {
      type: "confirm",
      name: "devAllowRebase",
      message: "Allow rebase and fast-forward on development branch?",
      default: false,
    },
    {
      type: "confirm",
      name: "devAllowNoFastForward",
      message: "Allow basic merge (no fast-forward) on development branch?",
      default: false,
    },
    {
      type: "input",
      name: "pipelineName",
      message: "Enter the Azure Pipeline name:",
      default: defaultPipelineName,
      validate: validateSetting,
    },
    {
      type: "input",
      name: "pipelineYamlPath",
      message: "Enter the path to the pipeline YAML file:",
      default: defaultPipelineYamlPath,
      validate: validateSetting,
    },
  ];
}

/**
 * Applies the recommended best-practice branch-policy/merge defaults onto the
 * answers object (used when the user does not customize in detail).
 *
 * @param {object} answers - must already have `projectNameNormalized` set
 * @param {string} [pipelineYamlPath] - the pipeline file to register
 */
export function applyBestPracticeDefaults(
  answers,
  pipelineYamlPath = DEFAULT_PIPELINE_YAML_PATH,
) {
  answers.mainBranch = "main";
  answers.devBranch = "development";
  answers.setDevBranchAsDefault = true;
  answers.minReviewers = 1;
  answers.mainResetOnSourcePush = true;
  answers.mainAllowSquashMerge = true;
  answers.mainAllowRebaseMerge = true;
  answers.mainAllowRebase = false;
  answers.mainAllowNoFastForward = false;
  answers.devAllowSquashMerge = true;
  answers.devAllowRebaseMerge = true;
  answers.devAllowRebase = false;
  answers.devAllowNoFastForward = false;
  answers.pipelineName = answers.projectNameNormalized;
  answers.pipelineYamlPath = pipelineYamlPath;
}
