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
//   • OWN_FORMATS, ERROR_EXPORT, TICKS_FORMAT → strings
//   • TICKS_FILE, DRAFT_FOLDER     → strings
//   • ANNOUNCED_FORMAT, ANNOUNCED_FILE, EMAILS_FOLDER → strings
//   • MAIN_BRANCH                  → string
// ----------------------------------------------------------------------------------

// Where the schema repositories live, until the user sets another root in the Git settings.
export const DEFAULT_GIT_ROOT = 'https://github.com/myesac/';

// The repository offered for cloning.
export const DEFAULT_REPO = 'adf-schemas.git';

// The folder in that repository with the schemas to check data with, until the user chooses another.
export const DEFAULT_SCHEMA_FOLDER = 'proposed-schemas/Commair';

// The folder in that repository with the data, used when a root folder is chosen before a data folder.
export const DEFAULT_DATA_FOLDER = 'proposed-datafiles';

// The change requests of a schema, in the folder of that schema, beside its versions.
export const CANDIDATES_FOLDER = 'change-candidates';

// The other folders in that repository, until the user chooses others in the settings.
export const REGISTRY_FOLDER = 'registry';
export const RELEASED_FOLDER = 'venue-definition-schemas';

// The files that hold a change request, e.g. SCR-004-a-soft-advisory-limit-convention.md.
export const CANDIDATE_FILE = /^SCR-\d+.*\.md$/i;

// Data files in a folder with this name are listed only when asked for. In lower case.
export const SPLIT_FOLDER = 'splitfiles';

// What the files that this app makes call themselves: a list of errors that was exported, and the
// ticks of the change requests. Files that were made before have these names too.
export const OWN_FORMATS = 'viasat-schema-hub/';
export const ERROR_EXPORT = `${OWN_FORMATS}errors`;
export const TICKS_FORMAT = `${OWN_FORMATS}candidates`;

// In the change requests folder: the ticks, and for each version the folder with its draft schema.
export const TICKS_FILE = 'applied.json';
export const DRAFT_FOLDER = 'schema';

// The git branch that the change requests are edited on.
export const MAIN_BRANCH = 'main';

// Beside the catalog: what the subscribers were told, and the folder with the templates of the emails.
export const ANNOUNCED_FORMAT = `${OWN_FORMATS}announced`;
export const ANNOUNCED_FILE = 'announced.json';
export const EMAILS_FOLDER = 'email-templates';
