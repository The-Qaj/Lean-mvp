from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile

from .auth import DB, Me
from .models import EditProfile, Message, NewComment, Person, Post, Profile
from .photos import normalize

router = APIRouter()


def require(row):
    if not row:
        raise HTTPException(404, "Запись не найдена")
    return row


@router.get("/me", tags=["Профиль"])
def profile(me: Me) -> Profile:
    return Profile(**me)


@router.patch("/me", tags=["Профиль"])
def update(data: EditProfile, me: Me, db: DB) -> Profile:
    return db.execute("""
        UPDATE users SET name=%s, search_name=%s, bio=%s WHERE id=%s RETURNING id,name,bio,avatar_version
    """, (data.name, data.name.casefold(), data.bio.strip(), me["id"])).fetchone()


async def one_avatar(request: Request):
    if [name for name, _ in (await request.form()).multi_items()] != ["photo"]:
        raise HTTPException(422, "Выберите одно фото профиля")


@router.put("/me/avatar", tags=["Профиль"], dependencies=[Depends(one_avatar)])
def upload_avatar(me: Me, db: DB, photo: UploadFile = File()) -> Profile:
    data = normalize(photo, avatar=True)
    return db.execute("""
        UPDATE users SET avatar=%s, avatar_version=gen_random_uuid()
        WHERE id=%s RETURNING id,name,bio,avatar_version
    """, (data, me["id"])).fetchone()


@router.delete("/me/avatar", tags=["Профиль"])
def remove_avatar(me: Me, db: DB) -> Profile:
    return db.execute("""
        UPDATE users SET avatar=NULL, avatar_version=NULL
        WHERE id=%s RETURNING id,name,bio,avatar_version
    """, (me["id"],)).fetchone()


@router.get("/people/{id}/avatar", tags=["Профиль"], response_class=Response,
            responses={200: {"content": {"image/jpeg": {}}}})
def avatar(id: int, me: Me, db: DB):
    row = require(db.execute("SELECT avatar FROM users WHERE id=%s AND avatar IS NOT NULL",
                             (id,)).fetchone())
    return Response(row["avatar"], media_type="image/jpeg",
                    headers={"Cache-Control": "private, no-store"})


PEOPLE = """
    SELECT u.id,u.name,u.bio,u.avatar_version, CASE
        WHEN f.accepted THEN 'friend'
        WHEN f.sender=%(me)s THEN 'outgoing'
        WHEN f.sender IS NOT NULL THEN 'incoming'
        ELSE 'none' END AS relation
    FROM users u LEFT JOIN friends f ON
        (f.sender=u.id AND f.recipient=%(me)s) OR (f.recipient=u.id AND f.sender=%(me)s)
    WHERE u.id<>%(me)s
"""


@router.get("/people", tags=["Друзья"])
def people(me: Me, db: DB, q: str = Query("", max_length=50),
           after: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=50),
           group: int = Query(0, ge=0, le=2)) -> list[Person]:
    if "\x00" in q:
        raise HTTPException(422, "Проверьте строку поиска")
    relation = ("", " AND f.accepted", " AND NOT f.accepted")[group]
    return db.execute(PEOPLE + relation + " AND strpos(u.search_name,%(term)s)>0 AND u.id>%(after)s ORDER BY u.id LIMIT %(limit)s",
                      {"me": me["id"], "term": q.strip().casefold(), "after": after, "limit": limit}).fetchall()


@router.put("/friends/{id}", tags=["Друзья"])
def befriend(id: int, me: Me, db: DB) -> Person:
    if id == me["id"]:
        raise HTTPException(422, "Нельзя отправить заявку себе")
    require(db.execute("SELECT id FROM users WHERE id=%s", (id,)).fetchone())
    db.execute("""
        INSERT INTO friends(sender,recipient) VALUES (%s,%s)
        ON CONFLICT (least(sender,recipient),greatest(sender,recipient))
        DO UPDATE SET accepted = friends.accepted OR friends.sender=excluded.recipient
    """, (me["id"], id))
    return db.execute(PEOPLE + " AND u.id=%(id)s", {"me": me["id"], "id": id}).fetchone()


@router.delete("/friends/{id}", tags=["Друзья"])
def unfriend(id: int, me: Me, db: DB) -> Person:
    args = {"me": me["id"], "id": id}
    db.execute("""
        DELETE FROM friends WHERE (sender=%(me)s AND recipient=%(id)s)
        OR (sender=%(id)s AND recipient=%(me)s)
    """, args)
    return require(db.execute(PEOPLE + " AND u.id=%(id)s", args).fetchone())


AUTHOR = "json_build_object('id',u.id,'name',u.name,'bio',u.bio,'avatar_version',u.avatar_version) AS author"
POSTS = f"""
    SELECT p.id,p.body AS text,p.created_at,{AUTHOR},p.photo IS NOT NULL AS has_photo,
        EXISTS(SELECT 1 FROM likes WHERE post_id=p.id AND user_id=%(me)s) AS liked,
        (SELECT count(*) FROM likes WHERE post_id=p.id) AS likes,
        (SELECT count(*) FROM comments WHERE post_id=p.id) AS comments
    FROM posts p JOIN users u ON u.id=p.author_id
"""


def post(db, me, id):
    return require(db.execute(POSTS + " WHERE p.id=%(id)s", {"me": me["id"], "id": id}).fetchone())


@router.get("/posts", tags=["Лента"])
def feed(me: Me, db: DB, before: int | None = None,
         limit: int = Query(20, ge=1, le=50)) -> list[Post]:
    return db.execute(POSTS + """
        WHERE p.id < COALESCE(%(before)s::bigint,2147483648) ORDER BY p.id DESC LIMIT %(limit)s
    """, {"me": me["id"], "limit": limit, "before": before}).fetchall()


async def check_parts(request: Request):
    form = await request.form()
    if set(form) - {"text", "request_id", "photo"} or len(form) != len(form.multi_items()):
        raise HTTPException(422, "Допускается только одно фото")


@router.post("/posts", tags=["Лента"], dependencies=[Depends(check_parts)])
def publish(me: Me, db: DB, request_id: UUID = Form(),
            text: str = Form(min_length=1, max_length=2000),
            photo: UploadFile | None = File(None)) -> Post:
    if not text.strip() or "\x00" in text:
        raise HTTPException(422, "Введите текст публикации")
    previous = db.execute("SELECT id FROM posts WHERE author_id=%s AND request_id=%s",
                          (me["id"], request_id)).fetchone()
    if previous:
        return post(db, me, previous["id"])
    data = normalize(photo) if photo else None
    usage = db.execute("""SELECT count(*) AS n,coalesce(sum(octet_length(photo)),0) AS bytes
                          FROM posts WHERE author_id=%s""", (me["id"],)).fetchone()
    if usage["n"] >= 1000 or usage["bytes"] + len(data or b"") > 100 * 1024**2:
        raise HTTPException(429, "Достигнут лимит публикаций или фотографий")
    row = db.execute("""
        INSERT INTO posts(author_id,request_id,body,photo) VALUES (%s,%s,%s,%s)
        ON CONFLICT(author_id,request_id) DO NOTHING RETURNING id
    """, (me["id"], request_id, text.strip(), data)).fetchone()
    if not row:
        row = db.execute("SELECT id FROM posts WHERE author_id=%s AND request_id=%s",
                         (me["id"], request_id)).fetchone()
    return post(db, me, row["id"])


@router.get("/posts/{id}/photo", tags=["Лента"], response_class=Response,
            responses={200: {"content": {"image/jpeg": {}}}})
def photo(id: int, me: Me, db: DB):
    row = require(db.execute("SELECT photo FROM posts WHERE id=%s AND photo IS NOT NULL",
                             (id,)).fetchone())
    return Response(row["photo"], media_type="image/jpeg", headers={"Cache-Control": "private, no-store"})


@router.put("/posts/{id}/like", tags=["Лента"])
def like(id: int, me: Me, db: DB) -> Post:
    require(db.execute("SELECT 1 FROM posts WHERE id=%s", (id,)).fetchone())
    db.execute("INSERT INTO likes VALUES (%s,%s) ON CONFLICT DO NOTHING", (id, me["id"]))
    return post(db, me, id)


@router.delete("/posts/{id}/like", tags=["Лента"])
def unlike(id: int, me: Me, db: DB) -> Post:
    db.execute("DELETE FROM likes WHERE post_id=%s AND user_id=%s", (id, me["id"]))
    return post(db, me, id)


COMMENTS = f"""
    SELECT c.id,c.body AS text,c.created_at,{AUTHOR}
    FROM comments c JOIN users u ON u.id=c.author_id WHERE c.post_id=%s
"""


@router.get("/posts/{id}/comments", tags=["Комментарии"])
def comments(id: int, me: Me, db: DB, after: int = Query(0, ge=0),
             limit: int = Query(50, ge=1, le=50)) -> list[Message]:
    require(db.execute("SELECT 1 FROM posts WHERE id=%s", (id,)).fetchone())
    return db.execute(COMMENTS + " AND c.id>%s ORDER BY c.id LIMIT %s", (id, after, limit)).fetchall()


@router.post("/posts/{id}/comments", tags=["Комментарии"])
def comment(id: int, data: NewComment, me: Me, db: DB) -> Message:
    require(db.execute("SELECT 1 FROM posts WHERE id=%s", (id,)).fetchone())
    existing = db.execute(COMMENTS + " AND c.author_id=%s AND c.request_id=%s",
                          (id, me["id"], data.request_id)).fetchone()
    if existing:
        return existing
    if db.execute("SELECT count(*) AS n FROM comments WHERE author_id=%s",
                  (me["id"],)).fetchone()["n"] >= 5000:
        raise HTTPException(429, "Достигнут лимит комментариев")
    db.execute("""
        INSERT INTO comments(post_id,author_id,request_id,body)
        VALUES (%s,%s,%s,%s) ON CONFLICT DO NOTHING
    """, (id, me["id"], data.request_id, data.text))
    return db.execute(COMMENTS + " AND c.author_id=%s AND c.request_id=%s",
                      (id, me["id"], data.request_id)).fetchone()
