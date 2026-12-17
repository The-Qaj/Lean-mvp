from io import BytesIO

from fastapi import HTTPException, UploadFile
from PIL import Image, ImageOps

MAX_BYTES = 5 * 1024**2
TYPES = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}


def normalize(file: UploadFile, *, avatar: bool = False) -> bytes:
    if file.size and file.size > MAX_BYTES:
        raise HTTPException(413, "Фото должно быть не больше 5 МБ")
    try:
        with Image.open(file.file, formats=list(TYPES.values())) as image:
            if image.format != TYPES.get(file.content_type) or getattr(image, "is_animated", False):
                raise ValueError()
            if image.width * image.height > 16_000_000:
                raise HTTPException(413, "Слишком большое разрешение фото")
            image.thumbnail((1600, 1600))
            output = BytesIO()
            photo = ImageOps.exif_transpose(image).convert("RGB")
            if avatar:
                photo = ImageOps.fit(photo, (384, 384), method=Image.Resampling.LANCZOS)
            photo.save(output, "JPEG", quality=86)
            return output.getvalue()
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        raise HTTPException(415, "Нужно одно фото JPEG, PNG или WebP") from None
