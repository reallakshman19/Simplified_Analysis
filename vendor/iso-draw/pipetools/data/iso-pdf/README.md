# Isometric PDF renderer

The browser worker uses Pyodide 0.29.3 with the NumPy and Matplotlib wheels
from that release. It renders the committed sketch through the same UXML
exchange path as the toolbar's UXML export. Python reads the sketch in the
worker's virtual filesystem.

`uxml-iso-5.0.1.zip` ships the Python source modules and the WT01 drawing
preset from the reviewed `uxml_iso_reviewed-5.0.1.zip`. Each member is
byte-identical to that source package. It includes neither a project nor a
reference drawing. The export dialog starts with the reviewed WT01 profile.
Its sheet, view, styling and pagination controls send per-export overrides
to the same Python renderer. The ten-sheet default can be changed in the
dialog. DPI, IFC mode and weld-dot size have no effect in the bundled
renderer and are omitted from the dialog.

Archive SHA-256 is
`debd095ede1988a17fd5a670fd5134130fde21af490c95023401f2531cf11b07`.
