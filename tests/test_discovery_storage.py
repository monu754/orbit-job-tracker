import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker

from backend import db as database
from backend.answers import defaults, discovery_data, save_discovery


class DiscoveryStorageTest(unittest.TestCase):
    def test_existing_and_legacy_workspaces(self):
        engine = create_engine("sqlite:///:memory:")
        sessions = sessionmaker(engine, expire_on_commit=False)
        with patch.object(database, "engine", engine), patch.object(database, "Session", sessions):
            database.init()
            self.assertNotIn("discovery_settings", inspect(engine).get_table_names())
            with sessions.begin() as session:
                user = database.User(email="example@example.org", password="fixture")
                session.add(user)
                session.flush()
                owner = user.id
                session.add(database.ApplicationDefaults(owner=owner, answers={"cgpa": "8.5"}))
            with engine.begin() as connection:
                connection.execute(text("CREATE TABLE discovery_settings (owner INTEGER PRIMARY KEY, preferences JSON, feedback JSON)"))
                connection.execute(text("INSERT INTO discovery_settings VALUES (:owner, :preferences, :feedback)"),
                                   dict(owner=owner, preferences='{"roles":"sales"}', feedback='{"1":"helpful"}'))
            database.init()
            database.init()
            with sessions.begin() as session:
                user = session.get(database.User, owner)
                self.assertEqual(defaults(session, user)["cgpa"], "8.5")
                saved = discovery_data(session, owner)
                self.assertEqual(saved["preferences"]["roles"], "sales")
                self.assertEqual(saved["feedback"]["1"], "helpful")
                save_discovery(session, owner, {**saved, "feedback": {}})
            database.init()
            with sessions() as session:
                self.assertEqual(discovery_data(session, owner)["feedback"], {})
        engine.dispose()
