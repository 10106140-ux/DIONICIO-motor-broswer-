import { DIONISIO_APP_FILES } from './dionisioApp';
import { DIONISIO_CORE_FILES, type RustProjectFile } from './dionisioCore';
import { DIONISIO_ENGINE_FILES } from './dionisioEngine';

export type { RustProjectFile };

export const RUST_PROJECT_FILES: RustProjectFile[] = [
  ...DIONISIO_CORE_FILES,
  ...DIONISIO_ENGINE_FILES,
  ...DIONISIO_APP_FILES,
];
