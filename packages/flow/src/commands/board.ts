import { define } from "gunshi";
import { buildBoard } from "../features/board/board.ts";
import { run } from "./run.ts";

export default define({
  args: {
    stdout: {
      type: "boolean",
      description: "Print the board instead of writing .devnotes/board.md",
    },
  },
  run: ({ values }) =>
    run((root) => {
      const board = buildBoard(root, !values.stdout);
      if (values.stdout) process.stdout.write(board.text);
      else console.log(`${board.file}: ${board.open} open, ${board.parked} parked`);
    }),
});
