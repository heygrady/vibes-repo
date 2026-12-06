"""A pytest-impacted extension: importing a module runs the `__init__.py` above it.

pytest-impacted links an import to the module it names, so `from pkg.sub import x` has no edge
to `pkg/__init__.py`. When a package's `__init__` re-exports its modules (a common shape, and
ours), a change in any of them reaches everything that imports anything from the package. The
extension adds the missing edge, from each package to each module below it (the graph's edges
run from imported to importer). Registered under the `pytest_impacted.strategies` entry-point
group, so it is on wherever this package is installed.
"""

from pathlib import Path
from typing import Any

from pytest_impacted.strategies import ImpactStrategy


class PackageInit(ImpactStrategy):
    """Adds the package-to-member edges; selects no tests of its own."""

    def enrich_dep_tree(self, dep_tree: Any, **_: Any) -> None:
        for node in list(dep_tree.nodes):
            if not isinstance(node, str):
                continue
            parts = node.split(".")
            for end in range(1, len(parts)):
                package = ".".join(parts[:end])
                if package in dep_tree:
                    dep_tree.add_edge(package, node)

    def find_impacted_tests(
        self,
        changed_files: list[str],
        impacted_modules: list[str],
        ns_module: str,
        tests_package: str | None = None,
        root_dir: Path | None = None,
        session: Any = None,
        *,
        dep_tree: Any,
    ) -> list[str]:
        return []
