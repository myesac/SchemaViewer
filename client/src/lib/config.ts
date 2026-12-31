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
// ----------------------------------------------------------------------------------

// Where the schema repositories live, until the user sets another root in the Git settings.
export const DEFAULT_GIT_ROOT = 'https://github.com/myesac/';

// The repository offered for cloning.
export const DEFAULT_REPO = 'adf-schemas.git';

// The folder in that repository with the schemas to check data with, until the user chooses another.
export const DEFAULT_SCHEMA_FOLDER = 'proposed-schemas/Commair';
