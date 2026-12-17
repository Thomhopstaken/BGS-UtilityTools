import * as Mx from "@mendix/extensions-api";

import { injectStyles, mountPane } from "../shared/design/pane";
import { applyTheme } from "../shared/design/theme";
import type { UnitAccess } from "../shared/rename/types";
import { ClassSearcherPane } from "./ClassSearcherPane";
import { openTarget } from "./openTarget";
import { searchClass } from "./search/classSearch";
import { NativeLayouts } from "./search/platforms";
import { loadStyleFolders } from "./styles/loadStyleFiles";
import markup from "./ui/pane.html";
import { PaneView } from "./ui/PaneView";

type Documents = UnitAccess<Mx.Primitives.UnitBase>;

// Wiring only: Studio Pro APIs in, DOM view and pane controller out.
export const component: Mx.IComponent = {
  async loaded(componentContext: Mx.ComponentContext) {
    const studioPro = Mx.getStudioProApi(componentContext);
    const model = studioPro.app.model;
    const files = studioPro.app.files;
    const editors = studioPro.ui.editors;

    injectStyles(document);
    applyTheme(document, await studioPro.ui.preferences.getPreferences());
    const view = new PaneView(mountPane(document, markup));
    const searchModel = {
      modules: model.modules,
      documents: {
        page: model.pages as unknown as Documents,
        snippet: model.snippets as unknown as Documents,
        layout: model.layouts as unknown as Documents,
        buildingBlock: model.buildingBlocks as unknown as Documents,
        pageTemplate: model.pageTemplates as unknown as Documents,
      },
      files: {
        // The overload without metadata is deprecated.
        getFiles: async (filter: string) => (await files.getFiles(filter, { metadata: true })).map((file) => file.path),
        getFile: (path: string) => files.getFile(path),
      },
      nativeLayouts: new NativeLayouts(),
    };
    const pane = new ClassSearcherPane(view, {
      search: (term) => searchClass(searchModel, term),
      loadStyles: () => loadStyleFolders(searchModel.files),
      open: (target) =>
        openTarget(
          {
            openDocument: (documentId) => editors.editDocument({ id: documentId }),
            // UNVERIFIED: the element overload focuses a page widget by its $ID (only used for entities so far).
            focusElement: (documentId, elementId) => editors.editDocument({ id: documentId }, { id: elementId }),
          },
          target,
        ),
    });
    view.onSubmit(() => void pane.submit());
    view.onOpen((target) => void pane.open(target));
    view.onClear(() => pane.clear());
    view.onFolderChange(() => pane.folderChosen());
    view.onClassChange(() => pane.classChosen());
    view.onQueryInput(() => pane.queryTyped());
    view.onReload(() => void pane.loadStyles());
    console.info("class searcher pane ready");
    // Not awaited: typing a class and searching work meanwhile.
    void pane.loadStyles();
  },
};
