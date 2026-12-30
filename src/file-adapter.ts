import { promises as fs } from "node:fs";
import path from "node:path";
import { glob } from "glob";
import {
  FileAdapter,
  FilePath,
  SearchPattern,
  toFilePath,
  toSearchPattern,
} from "./file-system.js";

export type { FileAdapter, FilePath, SearchPattern } from "./file-system.js";
export { joinFilePath, joinSearchPattern, parentFilePath, toFilePath, toSearchPattern } from "./file-system.js";

function isWithinRoot(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

class UnresolvedSymlinkError extends Error {
  readonly code = "EUNRESOLVEDSYMLINK";
}

export class NodeFileAdapter implements FileAdapter {
  private readonly root: string;
  private realRootPromise?: Promise<string>;

  constructor(root: string = process.cwd()) {
    this.root = path.resolve(root);
  }

  async listFiles(include?: SearchPattern[], exclude?: SearchPattern[]): Promise<FilePath[]> {
    const patterns = include?.length ? include : [toSearchPattern("**/*")];
    const ignore: SearchPattern[] = [];
    const fallbackExclude: SearchPattern[] = [];
    for (const rawPattern of exclude ?? []) {
      const pattern = toSearchPattern(rawPattern);
      // glob's Ignore class re-parses serialized pattern strings, which loses backslash-escaped braces.
      if (pattern.includes("\\{") || pattern.includes("\\}")) {
        fallbackExclude.push(pattern);
      } else {
        ignore.push(pattern);
      }
    }

    const included = new Set<string>();
    for (const pattern of patterns) {
      for (const filepath of await glob(toSearchPattern(pattern), {
        cwd: this.root,
        nodir: true,
        ignore: ignore.length ? ignore : undefined,
      })) {
        included.add(filepath.split(path.sep).join("/"));
      }
    }

    let candidatePaths: string[];
    if (fallbackExclude.length > 0) {
      const excluded = new Set<string>();
      for (const pattern of fallbackExclude) {
        for (const filepath of await glob(pattern, { cwd: this.root, nodir: true })) {
          excluded.add(filepath.split(path.sep).join("/"));
        }
      }
      candidatePaths = [];
      for (const filepath of included) {
        if (!excluded.has(filepath)) {
          candidatePaths.push(filepath);
        }
      }
    } else {
      candidatePaths = Array.from(included);
    }

    // Bound concurrent containment and file checks while preserving discovery order.
    const fileConcurrency = 16;
    const files: FilePath[] = [];
    for (let offset = 0; offset < candidatePaths.length; offset += fileConcurrency) {
      const resolved = await Promise.all(
        candidatePaths.slice(offset, offset + fileConcurrency).map(async (filepath) => {
          const relativePath = toFilePath(filepath);
          let absolutePath: string;
          try {
            absolutePath = await this.resolveContained(relativePath);
          } catch (error) {
            if (error instanceof UnresolvedSymlinkError) {
              return null;
            }
            throw error;
          }
          if ((await fs.stat(absolutePath)).isFile()) {
            return relativePath;
          }
          return null;
        }),
      );

      for (const item of resolved) {
        if (item !== null) {
          files.push(item);
        }
      }
    }
    return files;
  }

  async readFile(filepath: FilePath): Promise<string> {
    return await fs.readFile(await this.resolveContained(filepath), "utf8");
  }

  async writeFile(filepath: FilePath, content: string): Promise<void> {
    const absolutePath = this.absolutePath(filepath);
    const parent = path.dirname(absolutePath);
    await this.resolveContainedPath(parent, true);
    await fs.mkdir(parent, { recursive: true });
    await this.resolveContainedPath(parent);
    await this.resolveContainedPath(absolutePath, true);
    await fs.writeFile(absolutePath, content, "utf8");
  }

  async mkdir(dirpath: FilePath): Promise<void> {
    const absolutePath = this.absolutePath(dirpath);
    await this.resolveContainedPath(absolutePath, true);
    await fs.mkdir(absolutePath, { recursive: true });
    await this.resolveContainedPath(absolutePath);
  }

  private absolutePath(filepath: FilePath): string {
    toFilePath(filepath);
    const absolutePath = path.resolve(this.root, filepath);
    if (!isWithinRoot(this.root, absolutePath)) {
      throw new Error(`Path is outside the adapter root: ${filepath}`);
    }
    return absolutePath;
  }

  private async resolveContained(filepath: FilePath): Promise<string> {
    return await this.resolveContainedPath(this.absolutePath(filepath));
  }

  private getRealRoot(): Promise<string> {
    if (!this.realRootPromise) {
      this.realRootPromise = fs.realpath(this.root).catch((error) => {
        this.realRootPromise = undefined;
        throw error;
      });
    }
    return this.realRootPromise;
  }

  private async resolveContainedPath(target: string, allowMissing = false): Promise<string> {
    const realRoot = await this.getRealRoot();
    let current = target;
    while (true) {
      try {
        const realTarget = await fs.realpath(current);
        if (!isWithinRoot(realRoot, realTarget)) {
          throw new Error(`Resolved path is outside the adapter root: ${target}`);
        }
        return target;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          try {
            if ((await fs.lstat(current)).isSymbolicLink()) {
              throw new UnresolvedSymlinkError(`Cannot resolve symlink within the adapter root: ${current}`);
            }
          } catch (lstatError) {
            if ((lstatError as NodeJS.ErrnoException).code !== "ENOENT") {
              throw lstatError;
            }
          }
        }
        if ((error as NodeJS.ErrnoException).code !== "ENOENT" || !allowMissing || current === this.root) {
          throw error;
        }
        current = path.dirname(current);
      }
    }
  }
}

export const defaultFileAdapter = new NodeFileAdapter();
