import {useCallback, useEffect, useRef, useState} from 'react';
import {useApolloClient} from '@apollo/client';
import {shallowEqual, useDispatch, useSelector} from 'react-redux';
import gql from 'graphql-tag';
import {ContentSidePanel, ContentSidePanelNodeFragment, cmSetSidePanelSelection} from '@jahia/jcontent';
import type {ContentSidePanelNode, SidePanelThunk} from '@jahia/jcontent';

const SIDE_PANEL_NODE_QUERY = ContentSidePanelNodeFragment ? gql`
    query SearchAndReplaceSidePanelNode($uuid: String!) {
        jcr(workspace: EDIT) {
            nodeById(uuid: $uuid) {
                ...ContentSidePanelNode
            }
        }
    }
    ${ContentSidePanelNodeFragment}
` : null;

/** Whether jContent exports its side panel: jContent 3.8.0 and later */
const HAS_SIDE_PANEL = Boolean(ContentSidePanel && cmSetSidePanelSelection && SIDE_PANEL_NODE_QUERY);

interface JContentState {
    jcontent?: {
        sidePanelSelection?: string | null;
        previewIsFullScreen?: boolean;
    };
}

interface SidePanelNodeData {
    jcr?: {nodeById?: ContentSidePanelNode | null};
}

export const useResultSidePanel = () => {
    const client = useApolloClient();
    // The store of jContent runs thunks, which the type of dispatch does not know
    const dispatch = useDispatch() as unknown as (thunk: SidePanelThunk) => void;
    const {sidePanelSelection, previewIsFullScreen} = useSelector((state: JContentState) => ({
        sidePanelSelection: state.jcontent?.sidePanelSelection,
        previewIsFullScreen: Boolean(state.jcontent?.previewIsFullScreen)
    }), shallowEqual);
    const [node, setNode] = useState<ContentSidePanelNode | null>(null);
    const [failedUuid, setFailedUuid] = useState<string | null>(null);
    const requested = useRef<string | null>(null);

    useEffect(() => {
        if (!sidePanelSelection) {
            // oxlint-disable-next-line react/set-state-in-effect -- existing finding, kept when the module moved to oxlint
            setNode(null);
        }
    }, [sidePanelSelection]);

    // The store outlives this screen: close the panel when the screen goes, so no other screen opens on it
    useEffect(() => () => {
        requested.current = null;
        if (HAS_SIDE_PANEL && cmSetSidePanelSelection) {
            dispatch(cmSetSidePanelSelection(null));
        }
    }, [dispatch]);

    const openSidePanel = useCallback((uuid: string) => {
        if (!SIDE_PANEL_NODE_QUERY) {
            return;
        }

        requested.current = uuid;
        setFailedUuid(null);
        client.query<SidePanelNodeData>({query: SIDE_PANEL_NODE_QUERY, variables: {uuid}, fetchPolicy: 'network-only'})
            .then(({data}) => {
                if (requested.current !== uuid || !cmSetSidePanelSelection) {
                    return;
                }

                const found = data?.jcr?.nodeById;
                if (found) {
                    setNode(found);
                    dispatch(cmSetSidePanelSelection(found.path));
                } else {
                    console.error(`Search and Replace: cannot open the side panel, no item has the uuid ${uuid}`);
                    setFailedUuid(uuid);
                }
            })
            .catch(error => {
                console.error('Search and Replace: cannot open the side panel', error);
                if (requested.current === uuid) {
                    setFailedUuid(uuid);
                }
            });
    }, [client, dispatch]);

    const isOpen = HAS_SIDE_PANEL && Boolean(node) && sidePanelSelection === node?.path;

    return {
        node,
        openSidePanel: HAS_SIDE_PANEL ? openSidePanel : undefined,
        previewedUuid: isOpen ? node?.uuid : undefined,
        failedUuid,
        isFullScreen: isOpen && previewIsFullScreen
    };
};

interface ResultSidePanelProps {
    readonly node: ContentSidePanelNode | null;
}

export const ResultSidePanel = ({node}: ResultSidePanelProps) => (HAS_SIDE_PANEL && ContentSidePanel ? <ContentSidePanel node={node}/> : null);
