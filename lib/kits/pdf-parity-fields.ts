import type { Kit, KitField } from './types'
import { field, number, select } from './catalog'
export function pdfParityFields(kit: Kit, options: Record<string, string>): KitField[] | undefined {
  const password = field('password', 'PDF password (if protected)', '', 'password'),
    pages = field('pages', 'Pages (blank = all)', '', 'text')
  if (['pdf-protect', 'pdf-change-password', 'pdf-restrict'].includes(kit.slug))
    return [
      password,
      field(
        'newPassword',
        kit.slug === 'pdf-restrict' ? 'Owner password' : 'New opening password',
        '',
        'password',
      ),
      field('ownerPassword', 'Separate owner password (optional)', '', 'password'),
      ...[
        'print',
        'printHighQuality',
        'copy',
        'modify',
        'annotate',
        'fillForms',
        'assemble',
        'accessibility',
      ].map((key) =>
        field(
          'allow_' + key,
          'Allow ' + key,
          kit.slug === 'pdf-restrict' && key !== 'accessibility' ? 'false' : 'true',
          'checkbox',
        ),
      ),
    ]
  if (kit.slug === 'pdf-split')
    return [
      pages,
      select('splitMode', 'Split mode', ['individual', 'ranges', 'every-n']),
      ...(options.splitMode === 'ranges'
        ? [
            {
              ...field('groups', 'Page groups, one per line', '1-2\n3-4', 'textarea'),
              hint: 'Each line becomes one PDF. Example: 1-3,5',
            },
          ]
        : options.splitMode === 'every-n'
          ? [number('groupSize', 'Pages per PDF', 2, 1, 10000, 1)]
          : []),
      password,
    ]
  if (kit.slug === 'pdf-inspector')
    return [
      password,
      field('editMetadata', 'Save metadata changes', 'false', 'checkbox'),
      ...(options.editMetadata === 'true'
        ? [
            field('title', 'Title', ''),
            field('author', 'Author', ''),
            field('subject', 'Subject', ''),
            field('keywords', 'Keywords (comma separated)', ''),
            field('creator', 'Creator', ''),
          ]
        : []),
    ]
  if (
    [
      'pdf-page-numbers',
      'pdf-watermark',
      'pdf-header-footer',
      'pdf-add-date',
      'pdf-bates',
    ].includes(kit.slug)
  )
    return [
      pages,
      field(
        'caption',
        kit.slug === 'pdf-header-footer'
          ? 'Header template'
          : kit.slug === 'pdf-bates'
            ? 'Bates prefix'
            : 'Text / number format',
        kit.slug === 'pdf-page-numbers'
          ? '{page} / {pages}'
          : kit.slug === 'pdf-header-footer'
            ? '{filename}'
            : kit.slug === 'pdf-bates'
              ? 'ACME-'
              : '',
      ),
      ...(kit.slug === 'pdf-header-footer'
        ? [
            field('footer', 'Footer template', '{page} / {pages}'),
            select('footerPosition', 'Footer position', [
              'automatic',
              'bottom-left',
              'bottom-center',
              'bottom-right',
              'top-left',
              'top-center',
              'top-right',
            ]),
          ]
        : []),
      ...(kit.slug === 'pdf-add-date' ? [field('date', 'Date (blank = today)', '')] : []),
      ...(kit.slug === 'pdf-bates'
        ? [
            number('start', 'Starting number', 1, 0, 100000000, 1),
            number('digits', 'Number of digits', 6, 1, 12, 1),
            field('suffix', 'Bates suffix', ''),
          ]
        : []),
      select(
        'position',
        'Position',
        kit.slug === 'pdf-watermark'
          ? [
              'center',
              'bottom-center',
              'top-center',
              'bottom-left',
              'bottom-right',
              'top-left',
              'top-right',
            ]
          : kit.slug === 'pdf-header-footer'
            ? [
                'top-left',
                'top-center',
                'top-right',
                'bottom-left',
                'bottom-center',
                'bottom-right',
                'center',
              ]
            : [
                'bottom-center',
                'bottom-left',
                'bottom-right',
                'top-left',
                'top-center',
                'top-right',
                'center',
              ],
      ),
      number('fontSize', 'Font size (pt)', kit.slug === 'pdf-watermark' ? 36 : 12, 6, 144),
      field('color', 'Text color', '#262626', 'color'),
      number('margin', 'Edge margin (pt)', 24, 0, 300),
      ...(kit.slug === 'pdf-watermark'
        ? [
            number('opacity', 'Opacity (%)', 25, 1, 100),
            number('angle', 'Angle (degrees)', 35, -180, 180),
          ]
        : []),
      password,
    ]
  if (kit.slug === 'pdf-n-up')
    return [
      pages,
      select('pagesPerSheet', 'Pages per sheet', ['2', '4', '6', '9', '16']),
      number('width', 'Sheet width (pt)', 842, 100, 3000),
      number('height', 'Sheet height (pt)', 595, 100, 3000),
      number('margin', 'Sheet margin (pt)', 12, 0, 200),
      number('gap', 'Page gap (pt)', 8, 0, 100),
      password,
    ]
  if (kit.slug === 'pdf-resize')
    return [
      pages,
      select('paper', 'Paper size', ['A4', 'Letter', 'A3', 'A5', 'Legal', 'Custom']),
      select('orientation', 'Orientation', ['auto', 'portrait', 'landscape']),
      ...(options.paper === 'Custom'
        ? [
            number('width', 'Width (pt)', 595, 100, 3000),
            number('height', 'Height (pt)', 842, 100, 3000),
          ]
        : []),
      number('margin', 'Margin (pt)', 0, 0, 200),
      password,
    ]
  if (kit.slug === 'pdf-margins')
    return [
      pages,
      ...['top', 'right', 'bottom', 'left'].map((side) =>
        number(
          'margin' + side[0]!.toUpperCase() + side.slice(1),
          `${side} margin (pt)`,
          24,
          0,
          500,
        ),
      ),
      password,
    ]
  if (kit.slug === 'pdf-crop')
    return [
      pages,
      select('cropMode', 'Crop mode', ['manual', 'auto']),
      number(
        'margin',
        options.cropMode === 'auto' ? 'Padding around content (pt)' : 'Inset (pt)',
        24,
        0,
        500,
      ),
      password,
    ]
  if (kit.slug === 'pdf-to-images')
    return [
      pages,
      select('imageFormat', 'Image format', ['png', 'jpeg']),
      number('scale', 'Render scale', 1.5, 0.25, 4, 0.25),
      number('quality', 'JPEG quality (%)', 85, 10, 100),
      password,
    ]
  if (kit.slug === 'pdf-compress')
    return [
      select('compressionMode', 'Compression', ['image', 'lossless']),
      number('scale', 'Image scale', 1, 0.25, 3, 0.25),
      number('quality', 'Image quality (%)', 70, 10, 100),
      field('keepLarger', 'Keep result even if it grows', 'false', 'checkbox'),
      password,
    ]
  return undefined
}
