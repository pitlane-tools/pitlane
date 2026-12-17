import { execFileSync } from "node:child_process";
import { lstat, mkdtemp, mkdir, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

import { generateD1Migrations } from "./migrations.ts";

let root: string;
let from: string;
let to: string;

beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "d1-migrations-"));
    from = path.join(root, "migrations");
    to = path.join(root, "d1-migrations");
    await mkdir(from, { recursive: true });
});

/** Writes a `data-table` migration in the on-disk shape `loadMigrations` reads. */
async function migration(id: string, name: string, up: string): Promise<void> {
    let directory = path.join(from, `${id}_${name}`);
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, "up.sql"), up);
}

/** Every file in the output directory, by name, with its contents. */
async function snapshot(): Promise<Record<string, string>> {
    let files: Record<string, string> = {};
    for (let entry of (await readdir(to)).sort()) {
        files[entry] = await readFile(path.join(to, entry), "utf8");
    }
    return files;
}

describe("generateD1Migrations", () => {
    it("names files the way Wrangler's runner expects", async () => {
        await migration("20260101000000", "create_post", "create table post (id integer);");

        let generated = await generateD1Migrations({ from, to });

        expect(generated).toEqual([
            {
                id: "20260101000000",
                name: "create_post",
                file: path.relative(process.cwd(), path.join(to, "20260101000000_create_post.sql")),
            },
        ]);
    });

    it("copies SQL verbatim, so a semicolon inside a trigger body survives", async () => {
        // A splitter naive enough to break on `;` would cut this in half and
        // emit two files' worth of invalid SQL.
        let trigger = [
            "create trigger bump after insert on post",
            "begin",
            "  update counter set n = n + 1;",
            "end;",
        ].join("\n");
        await migration("20260101000000", "add_trigger", trigger);

        await generateD1Migrations({ from, to });

        let sql = await readFile(path.join(to, "20260101000000_add_trigger.sql"), "utf8");
        expect(sql).toContain(trigger);
    });

    it("removes generated files whose migration is gone", async () => {
        await migration("20259999000000", "deleted", "select 1;");
        await migration("20260101000000", "kept", "select 1;");
        await generateD1Migrations({ from, to });
        await rm(path.join(from, "20259999000000_deleted"), { recursive: true });

        await generateD1Migrations({ from, to });

        expect(await readdir(to)).toEqual(["20260101000000_kept.sql"]);
    });

    it("leaves files it did not generate alone", async () => {
        await mkdir(to, { recursive: true });
        await writeFile(path.join(to, "README.md"), "hand-written");
        await migration("20260101000000", "kept", "select 1;");

        await generateD1Migrations({ from, to });

        expect((await readdir(to)).sort()).toEqual(["20260101000000_kept.sql", "README.md"]);
    });

    it("leaves a hand-written numbered migration alone", async () => {
        await mkdir(to, { recursive: true });
        await writeFile(path.join(to, "0001_manual.sql"), "create table manual (id integer);\n");
        await migration("20260101000000", "create", "create table posts (id integer);");

        await generateD1Migrations({ from, to });

        expect((await readdir(to)).sort()).toEqual([
            "0001_manual.sql",
            "20260101000000_create.sql",
        ]);
        expect(await readFile(path.join(to, "0001_manual.sql"), "utf8")).toBe(
            "create table manual (id integer);\n",
        );
    });

    it("refuses to overwrite a file it did not generate, before changing anything", async () => {
        await migration("20260101000000", "first", "create table old_first (id integer);");
        await migration("20260101000001", "gone", "create table gone (id integer);");
        await generateD1Migrations({ from, to });
        await writeFile(
            path.join(to, "20260102000000_manual.sql"),
            "create table manual (id integer);\n",
        );
        let before = await snapshot();

        await migration("20260101000000", "first", "create table new_first (id integer);");
        await rm(path.join(from, "20260101000001_gone"), { recursive: true });
        await migration("20260102000000", "manual", "create table generated (id integer);");

        await expect(generateD1Migrations({ from, to })).rejects.toThrow(
            path.join(to, "20260102000000_manual.sql"),
        );
        expect(await snapshot()).toEqual(before);
    });

    it("leaves a numbered symlink alone, even to a generated file", async () => {
        let elsewhere = path.join(root, "elsewhere");
        await migration("20260101000000", "linked", "create table linked (id integer);");
        await generateD1Migrations({ from, to: elsewhere });
        await rm(path.join(from, "20260101000000_linked"), { recursive: true });
        await migration("20260102000000", "create", "create table posts (id integer);");
        let link = path.join(to, "20260101000000_linked.sql");
        await mkdir(to, { recursive: true });
        await symlink(path.join(elsewhere, "20260101000000_linked.sql"), link);

        await generateD1Migrations({ from, to });

        expect((await lstat(link)).isSymbolicLink()).toBe(true);
    });

    it("refuses to write through a symlink, even to a generated file", async () => {
        let elsewhere = path.join(root, "elsewhere");
        await migration("20260101000000", "create", "create table old (id integer);");
        await generateD1Migrations({ from, to: elsewhere });
        let target = path.join(elsewhere, "20260101000000_create.sql");
        let before = await readFile(target, "utf8");
        await mkdir(to, { recursive: true });
        await symlink(target, path.join(to, "20260101000000_create.sql"));
        await migration("20260101000000", "create", "create table new (id integer);");

        await expect(generateD1Migrations({ from, to })).rejects.toThrow(
            path.join(to, "20260101000000_create.sql"),
        );
        expect(await readFile(target, "utf8")).toBe(before);
    });

    it.skipIf(process.platform === "win32")(
        "leaves a numbered FIFO alone without opening it",
        async () => {
            let fifo = path.join(to, "0001_hand_written.sql");
            await mkdir(to, { recursive: true });
            execFileSync("mkfifo", [fifo]);
            await migration("20260101000000", "create", "create table posts (id integer);");

            await generateD1Migrations({ from, to });

            expect((await lstat(fifo)).isFIFO()).toBe(true);
        },
        2_000,
    );

    it("refuses an empty source directory rather than emptying the output", async () => {
        await expect(generateD1Migrations({ from, to })).rejects.toThrow(/no migrations found/);
    });

    it("refuses a migration with nothing in it", async () => {
        await migration("20260101000000", "blank", "   \n");

        await expect(generateD1Migrations({ from, to })).rejects.toThrow(/empty `up`/);
    });

    it("leaves earlier output unchanged when a later migration is empty", async () => {
        await migration("20260101000000", "first", "create table old_first (id integer);");
        await migration("20260101000001", "second", "create table second (id integer);");
        await generateD1Migrations({ from, to });
        let before = await snapshot();

        await migration("20260101000000", "first", "create table new_first (id integer);");
        await rm(path.join(from, "20260101000001_second"), { recursive: true });
        await migration("20260102000000", "empty", "");

        await expect(generateD1Migrations({ from, to })).rejects.toThrow(/empty `up`/);
        expect(await snapshot()).toEqual(before);
    });
});
