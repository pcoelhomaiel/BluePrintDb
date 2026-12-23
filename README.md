# BluePrintDb

A tool for database diagrams and UML class diagrams. It is web first (React and TypeScript), and will later be packaged as a Windows app with
Tauri from the same code. You pick the type of diagram when you create it.

## Run it

```
npm install
npm run dev
```

Then open http://localhost:5183. `npm test` runs the tests and `npm run build` makes a production build in `dist`.

## Database diagrams

| To do this | Do this |
| --- | --- |
| See all your diagrams | Diagrams, at the top left. Each card can be opened, opened in a new window, duplicated or deleted |
| Start another diagram | New asks whether to open it in a new window or save this one and open it here |
| Add a table, view or enum | The buttons at the top, or press T, V or E. Double-clicking the canvas adds a table |
| Rename something or change a type | Double-click it. Tab moves to the next one |
| Add fields and set keys, index, unique, default, comment | Select the table and use the side panel. Enter in a name adds the next one |
| Reorder fields | Drag the grip beside a field in the side panel, or focus it and use the arrow keys |
| Choose a type | Pick from the list or type to filter it. Anything missing can be added as a type or created as an enum |
| Use an enum as a type | Pick it in the type list, or drag the enum's dot onto a field. Dropping it on a table's header adds a field |
| Add many enum values | Paste a list into a value, separated by lines or commas |
| Switch NOT NULL (◆) and NULLABLE (◇) | Click the diamond |
| Show or hide the lines to enums | Enum lines, at the top. The choice is kept with the diagram and applies to exports |
| Use your own colour | The + after the preset colours |
| Create a relationship | Point at a field and drag the dot beside it to another field. Drop it on a table's header to add the foreign key there |
| Link many to many | Select two tables, then choose Link many to many |
| Shape a line by hand | Select it, then drag a stretch or a corner. Drag a hollow dot to make a new corner, or double-click the line to add a break; double-click a break to remove it. Corners stay square and snap into line, unless Alt is held. Back to automatic, in the side panel, undoes it all |
| Resize | Select a table and drag any edge or corner |
| Fit to contents | Fit, or double-click an edge. With nothing selected it fits everything |
| Pan and zoom | Scroll or Space + drag to pan, Ctrl + scroll to zoom, 0 to show everything |

Symbols on a field: gold key for primary, grey key for foreign, magnifier for indexed, UQ for unique.

Every diagram is kept in the browser automatically, and Save does it right away. Clearing the browser's site data removes them, so use Export to write a
`.json` file you can back up or share.

## Class diagrams

| To do this | Do this |
| --- | --- |
| Add a class | Class, at the top, press C, or double-click the canvas |
| Make it an interface, enum, struct or delegate | Select it and change its type in the side panel. I, E, S and D add one directly |
| Set visibility, abstract, sealed, static and definition | Select the class and use the side panel. Definitions show when you point at the class or method |
| Add an attribute or method | Double-click the empty space of that compartment, or use the side panel |
| Set a data type or return type | The second box of each row in the side panel. It suggests common types and your own classes, and accepts any text |
| Set parameters, default value, modifiers | The three dots beside the row |
| Write a member in one line | As UML: `- email: string = ""` or `+ Send(to: string): void`, on the canvas or in the name box. Tab goes from the name to the type |
| Add a package | Add package in the side panel with nothing selected, or press P. With classes selected, it goes around them |
| Fill a package | Drag classes in, or select it and choose Add class. Moving it moves what is inside |
| Colour a package | Select it and pick a colour. Use this colour on everything inside applies it to the classes |
| Relate two classes | Choose the kind of line on the left, then drag from a dot around one class to another class |
| Draw multiplicities as crow's feet | Crow's foot, at the top. 1..* goes back to the UML way |
| Shape a line by hand | As in database diagrams. The square ends also slide around their class |
| Show or hide the lines from attributes to enums | Enum lines, at the top |
| Set multiplicity, role, arrow or kind of line | Select the line and use the side panel |

For aggregation and composition, drag from the whole to the part. For the arrows, drag from the child, class or user to
what it inherits from, implements or uses.

## How it is built

- `src/model` holds the diagram and every operation on it as pure functions. It has no React and is where the tests are.
- `src/canvas` draws the model as SVG. `Canvas.tsx` handles the pointer for every diagram; `DbSurface` and `ClassSurface`
  say what is drawn, hit and connected in each type.
- `src/ui` has the top bar, side panel and image export.
- `src/platform` opens and saves files and opens windows. The Tauri version will add its own implementation there.
- `src/library.ts` keeps all diagrams in the browser, and `src/navigation.ts` decides which one the address points to.
- `src/store.ts` holds the open diagram, undo history, selection and view.

Rules worth knowing before changing things:

- **Cardinality is derived from the foreign key field.** Nullable means the parent end is `0..1`, and unique means the child end is at most one. Only "at least one child" is stored on the relationship. Notation is just a drawing choice.
- **Editing never changes a table's size.** Fields that do not fit are counted in a "+N more" strip until the table is resized or fitted.
- **What is in a package is read from positions.** Nothing is stored, so a class belongs to the innermost package its middle is in.
- **Deleting a package keeps its classes** unless you choose to delete the contents too.
- **An enum type is a link, not text.** A field stores the enum's id, and its type text is kept equal to the enum's name.
