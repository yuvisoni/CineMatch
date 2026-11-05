"""Test Streamlit application navigation logic and session state integrity."""

import pytest
import streamlit as st
from app import navigate_to


def test_navigate_to_updates_session_state():
    """Verify navigate_to safely sets nav_radio, active_page, and selected_movie_id."""
    # Reset session state keys
    st.session_state.nav_radio = "Home"
    st.session_state.active_page = "Home"
    st.session_state.selected_movie_id = 1

    # Simulate clicking View Details on movie 356 (Forrest Gump)
    navigate_to("Movie Details", movie_id=356)

    assert st.session_state.nav_radio == "Movie Details"
    assert st.session_state.active_page == "Movie Details"
    assert st.session_state.selected_movie_id == 356

    # Simulate clicking View Details on movie 318 (The Shawshank Redemption)
    navigate_to("Movie Details", movie_id=318)

    assert st.session_state.nav_radio == "Movie Details"
    assert st.session_state.active_page == "Movie Details"
    assert st.session_state.selected_movie_id == 318

    # Simulate clicking CTA to go to For You without movie_id
    navigate_to("For You")

    assert st.session_state.nav_radio == "For You"
    assert st.session_state.active_page == "For You"
    # selected_movie_id should remain unchanged when movie_id is None
    assert st.session_state.selected_movie_id == 318
