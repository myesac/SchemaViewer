// ----------------------------------------------------------------------------------
//  Name:    config.ts
//  Author:  Mark Casey
//
//  Purpose: Defaults that belong to where the app is used rather than to how it works.
//           Change these to use it with other repositories.
//
//  Exported API:
//   • DEFAULT_GIT_ROOT             → string
//   • DEFAULT_REPO                 → string
//   • DEFAULT_SCHEMA_FOLDER        → string
//   • DEFAULT_DATA_FOLDER          → string
//   • CANDIDATES_FOLDER, REGISTRY_FOLDER, RELEASED_FOLDER → strings
//   • CANDIDATE_FILE               → RegExp
//   • SPLIT_FOLDER                 → string
//   • ERROR_EXPORT                 → string
// ----------------------------------------------------------------------------------

// Where the schema repositories live, until the user sets another root in the Git settings.
export const DEFAULT_GIT_ROOT = 'https://github.com/myesac/';

// The repository offered for cloning.
export const DEFAULT_REPO = 'adf-schemas.git';

// The folder in that repository with the schemas to check data with, until the user chooses another.
export const DEFAULT_SCHEMA_FOLDER = 'proposed-schemas/Commair';

// The folder in that repository with the data, used when a root folder is chosen before a data folder.
export const DEFAULT_DATA_FOLDER = 'proposed-datafiles';

// The other folders in that repository, until the user chooses others in the settings.
export const CANDIDATES_FOLDER = 'change-candidates';
export const REGISTRY_FOLDER = 'registry';
export const RELEASED_FOLDER = 'venue-definition-schemas';

// The files that hold a change request, e.g. SCR-004-a-soft-advisory-limit-convention.md.
export const CANDIDATE_FILE = /^SCR-\d+.*\.md$/i;

// Data files in a folder with this name are listed only when asked for. In lower case.
export const SPLIT_FOLDER = 'splitfiles';

// What an exported list of errors calls itself. Files that were exported before have it too.
export const ERROR_EXPORT = 'viasat-schema-hub/errors';
